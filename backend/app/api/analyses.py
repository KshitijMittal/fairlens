"""Analyses API: inspect, run (streaming), list, get."""
import asyncio
import json
import logging
import os
import queue
import secrets
import threading
import time
import uuid

from fastapi import (APIRouter, Depends, File, Form, HTTPException, Query, Request, Response,
                     UploadFile)
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from app.api.auth import require_user
from app.auth.sessions import optional_user
from app.core import repair_cache, result_cache
from app.core.problems import problem_body
from app.core.settings import ANALYSIS_BUDGET_SECONDS, SAMPLING_THRESHOLD
from app.db import Repository
from app.services import engine, llm, rate_limit, repairs
from app.services.engine import AnalysisBudgetExceeded
from app.services.parsing import (ConfirmationError, ParseError, build_confirmation_card,
                                  clean, column_summary, detect, positive_for, read_csv,
                                  validate_confirmations)
from app.services.samples import read_sample
from app.services.upload import (MAX_SAMPLE_ROWS, compute_sha256,
                                 validate_and_read_upload, validate_clean_shape)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/analyses", tags=["analyses"])

# TRD 7.4: one flag, one code path, decided by measurement of the proxy.
STREAMING_ENABLED = os.getenv("NEXT_PUBLIC_ANALYSIS_STREAMING", "1") != "0"

STAGES = [
    ("parsing", "Reading your file"),
    ("cleaning", "Cleaning and encoding"),
    ("training", "Training the stand-in model"),
    ("measuring", "Measuring fairness"),
    ("influence", "Computing feature influence"),
    ("saving", "Saving results"),
]


class InspectResponse(BaseModel):
    shape: dict
    card: dict
    metadata: dict


def _problem(code: str, title: str, status: int, detail: str,
             fields: list[str] | None = None, **extra) -> dict:
    return {**problem_body(code, title, status, detail, fields=fields), **extra}


BUDGET_DETAIL = (
    f"The analysis took longer than the {ANALYSIS_BUDGET_SECONDS}-second budget. "
    "Analyse a random sample of the file or drop some columns and try again."
)


def _check_deadline(deadline: float | None) -> None:
    if deadline is not None and time.monotonic() > deadline:
        raise AnalysisBudgetExceeded()


@router.post("/inspect")
async def inspect(request: Request, file: UploadFile = File(...),
                  sheet: str | None = Form(None),
                  outcome: str | None = Form(None),
                  group: str | None = Form(None),
                  positive: str | None = Form(None),
                  sample: bool = Form(False)) -> InspectResponse:
    """Parse and validate an uploaded file, return the confirmation card.

    No authentication and no storage: the rows live only for this request.
    Explicit outcome/group/positive form fields let the user map columns when
    automatic detection cannot.
    """
    file_bytes, file_type, frame, parse_meta = await validate_and_read_upload(
        request, file, sheet, allow_oversize=sample)
    frame, clean_stats = clean(frame)
    validate_clean_shape(frame)
    summary = column_summary(frame)

    try:
        if outcome is not None or group is not None or positive is not None:
            if not outcome or not outcome.strip():
                raise ConfirmationError("validation_error", "Choose an outcome column.", "outcome")
            if not group or not group.strip():
                raise ConfirmationError("validation_error", "Choose a group column.", "group")
            chosen_positive = (positive.strip() if positive and positive.strip()
                               else positive_for(frame, outcome.strip()))
            detection = {"outcome": outcome.strip(), "group": group.strip(),
                         "positive": chosen_positive}
            outcome_col, positive_val, group_col = validate_confirmations(frame, detection)
            detection = {"outcome": outcome_col, "positive": positive_val, "group": group_col}
        else:
            detection = detect(frame)
            outcome_col, positive_val, group_col = validate_confirmations(frame, detection)
            detection = {"outcome": outcome_col, "positive": positive_val, "group": group_col}
    except ConfirmationError as exc:
        raise HTTPException(status_code=422, detail=_problem(
            exc.code, "Invalid confirmation", 422, exc.detail,
            fields=[exc.field] if exc.field else [], **summary))
    except ParseError as exc:
        raise HTTPException(status_code=422, detail=_problem(
            "ambiguous_confirmation", "Cannot auto-detect columns", 422, str(exc), **summary))
    card = build_confirmation_card(frame, detection)

    metadata = {
        "rows": frame.shape[0],
        "column_names": list(frame.columns),
        **summary,
        "columns": frame.shape[1],
        "parse": parse_meta,
        "clean": clean_stats,
        "sha256": compute_sha256(file_bytes),
        "file_type": file_type,
        "filename": file.filename,
        "is_sample": False,
        "sampling_required": frame.shape[0] > SAMPLING_THRESHOLD,
    }
    return InspectResponse(shape={"rows": frame.shape[0], "columns": frame.shape[1]},
                           card=card, metadata=metadata)


def _execute(request: Request, file_bytes: bytes, frame, clean_stats: dict,
             confirmations: dict, filename: str, user_id: uuid.UUID, progress=None,
             deadline: float | None = None) -> dict:
    """Run the engine and store the result. Called from a worker thread or inline."""
    result = engine.run(file_bytes, filename, confirmations=confirmations, frame=frame,
                        clean_stats=clean_stats, progress=progress, deadline=deadline)
    _check_deadline(deadline)
    result["id"] = str(uuid.uuid4())
    result["dataset"]["name"] = filename
    result["dataset"]["sha256"] = compute_sha256(file_bytes)
    result["dataset"]["is_sample"] = False
    result["dataset"]["sheet"] = confirmations.get("sheet")
    repo = request.app.state.repo
    generated = llm.generate_narrative(result, repo=repo)
    _check_deadline(deadline)
    repo.create_analysis(result, user_id)
    result["narrative"] = llm.narrative_payload(generated)
    llm.remember_narrative(repo, result, generated)
    return result


async def _stream(request: Request, file_bytes: bytes, frame, clean_stats: dict,
                  confirmations: dict, filename: str, user_id: uuid.UUID):
    """Yield NDJSON frames while the engine works in a worker thread (TRD 7.2)."""
    events: queue.Queue = queue.Queue()
    deadline = time.monotonic() + ANALYSIS_BUDGET_SECONDS

    def progress(index: int) -> None:
        events.put(("stage", {"stage": STAGES[index - 1][0], "index": index,
                              "total": len(STAGES), "label": STAGES[index - 1][1]}))

    def work() -> None:
        try:
            result = _execute(request, file_bytes, frame, clean_stats, confirmations,
                              filename, user_id, progress, deadline=deadline)
        except AnalysisBudgetExceeded:
            events.put(("error", {"problem": _problem(
                "analysis_budget_exceeded", "Analysis budget exceeded", 504, BUDGET_DETAIL)}))
            return
        except Exception:
            logger.exception("Analysis run failed")
            events.put(("error", {"problem": _problem(
                "internal_error", "Analysis failed", 500,
                "An internal error occurred during analysis.")}))
            return
        events.put(("stage", {"stage": "saving", "index": 6, "total": len(STAGES),
                              "label": STAGES[5][1]}))
        events.put(("result", {"payload": result}))

    threading.Thread(target=work, daemon=True).start()

    last_ping = time.monotonic()
    while True:
        if time.monotonic() > deadline:
            yield json.dumps({"event": "error", "problem": _problem(
                "analysis_budget_exceeded", "Analysis budget exceeded", 504,
                BUDGET_DETAIL)}) + "\n"
            return
        try:
            event, body = events.get_nowait()
        except queue.Empty:
            if time.monotonic() - last_ping >= 5:
                last_ping = time.monotonic()
                yield json.dumps({"event": "ping"}) + "\n"
            await asyncio.sleep(0.1)
            continue
        yield json.dumps({"event": event, **body}) + "\n"
        if event in ("result", "error"):
            return


@router.post("", response_model=None)
async def run_analysis(
    request: Request,
    file: UploadFile = File(...),
    confirmations: str = Form(...),
    user_id: uuid.UUID | None = Depends(optional_user),
) -> StreamingResponse | JSONResponse:
    """Run a full analysis. Own-file uploads require a session (F8-AC5)."""
    user_id = rate_limit.check_analysis_limit(
        request, request.app.state.repo, user_id, require_user=True)
    assert user_id is not None
    try:
        data = json.loads(confirmations)
        if not isinstance(data, dict):
            raise TypeError
        for key in ("outcome", "positive", "group"):
            data[key]
        confirmations_dict = data
    except (json.JSONDecodeError, KeyError, TypeError):
        raise HTTPException(status_code=422, detail=_problem(
            "ambiguous_confirmation", "Invalid confirmation", 422,
            "The confirmation must name the outcome, positive value and group column.",
            fields=["outcome", "positive", "group"]))

    filename = file.filename or "upload.csv"
    sampling = confirmations_dict.get("sampling")
    if sampling is not None and not isinstance(sampling, dict):
        raise HTTPException(status_code=422, detail=_problem(
            "validation_error", "Invalid sampling choice", 422,
            "The sampling choice must be an object with an enabled flag.",
            fields=["sampling"]))
    sampling_requested = bool(sampling and sampling.get("enabled"))
    file_bytes, _file_type, frame, _parse_meta = await validate_and_read_upload(
        request, file, confirmations_dict.get("sheet"), allow_oversize=sampling_requested)
    frame, clean_stats = clean(frame)
    validate_clean_shape(frame)

    try:
        outcome_col, positive, group_col = validate_confirmations(frame, confirmations_dict)
    except ConfirmationError as exc:
        raise HTTPException(status_code=422, detail=_problem(
            exc.code, "Invalid confirmation", 422, exc.detail,
            fields=[exc.field] if exc.field else []))
    confirmations_dict = {**confirmations_dict, "outcome": outcome_col,
                          "positive": positive, "group": group_col}

    if len(frame) > SAMPLING_THRESHOLD and not sampling_requested:
        raise HTTPException(status_code=422, detail=_problem(
            "sampling_required", "Sampling choice required", 422,
            f"The file has {len(frame):,} rows. Choose a {SAMPLING_THRESHOLD:,}-row sample "
            "before running."))
    if sampling_requested:
        # Only the offered random sample size is supported, whatever the client sent.
        confirmations_dict = {**confirmations_dict,
                              "sampling": {**sampling, "enabled": True,
                                           "size": MAX_SAMPLE_ROWS}}

    if not STREAMING_ENABLED:
        deadline = time.monotonic() + ANALYSIS_BUDGET_SECONDS
        try:
            result = await asyncio.wait_for(
                asyncio.to_thread(_execute, request, file_bytes, frame, clean_stats,
                                  confirmations_dict, filename, user_id, None, deadline),
                timeout=ANALYSIS_BUDGET_SECONDS)
        except (asyncio.TimeoutError, AnalysisBudgetExceeded):
            raise HTTPException(status_code=504, detail=_problem(
                "analysis_budget_exceeded", "Analysis budget exceeded", 504, BUDGET_DETAIL))
        return JSONResponse(content=result)

    return StreamingResponse(
        _stream(request, file_bytes, frame, clean_stats, confirmations_dict, filename, user_id),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("")
async def list_analyses(
    request: Request,
    user_id: uuid.UUID = Depends(require_user),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    include_samples: bool = Query(True),
) -> JSONResponse:
    repo: Repository = request.app.state.repo
    analyses = repo.list_analyses(user_id, limit=limit, offset=offset,
                                 include_samples=include_samples)
    return JSONResponse(content=jsonable_encoder(
        {"analyses": analyses, "limit": limit, "offset": offset}))


@router.delete("/{analysis_id}", status_code=204)
async def delete_analysis(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID = Depends(require_user),
) -> Response:
    try:
        parsed_id = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")
    repo: Repository = request.app.state.repo
    owner = repo.get_analysis_owner(parsed_id)
    if owner is None or owner != user_id:
        raise HTTPException(status_code=404, detail="Not found")
    repo.delete_analysis(parsed_id, user_id)
    return Response(status_code=204)


@router.get("/{analysis_id}")
async def get_analysis(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID | None = Depends(optional_user),
) -> JSONResponse:
    """Stored payload for its owner, or the cached payload of an anonymous sample run."""
    try:
        parsed_id = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")

    cached = result_cache.get(str(parsed_id))
    if cached:
        return JSONResponse(content=cached)

    repo: Repository = request.app.state.repo
    owner = repo.get_analysis_owner(parsed_id)
    if owner is None or user_id is None or owner != user_id:
        raise HTTPException(status_code=404, detail="Not found")
    payload = repo.get_analysis(parsed_id)
    if not payload:
        raise HTTPException(status_code=404, detail="Not found")
    return JSONResponse(content=payload)


REPAIR_NOTE = ("Historical checks (C1) describe the past and cannot be changed by a repair. "
               "A Recommended repair moved every failing model-side check to Pass with an "
               "accuracy loss of at most 2 points.")
REPAIR_FIELDS = ("strategy", "label", "changed_rows", "changed_columns", "dropped_columns",
                 "accuracy_before", "parity_after", "amplification_after", "tpr_gap_after",
                 "accuracy_after", "verdict_after", "recommended", "summary")


def _repair_notice(parent: dict, rows: list[dict]) -> str | None:
    if any(row["recommended"] for row in rows):
        return None
    states = {c["code"]: c["state"] for c in parent["checks"]}
    failing = [code for code in repairs.MODEL_CHECKS if states.get(code) == "fail"]
    if failing:
        return "No repair recovered the failing check on this data."
    return "This analysis has no failing model-side check, so no repair is marked Recommended."


def _repair_body(analysis_id: str, parent: dict, rows: list[dict]) -> dict:
    strategies = []
    order = list(repairs.LABELS)
    for row in sorted(rows, key=lambda r: order.index(r["strategy"])):
        entry = {key: row.get(key) for key in REPAIR_FIELDS}
        entry["label"] = row.get("label") or repairs.LABELS[row["strategy"]]
        strategies.append(entry)
    return {
        "analysis_id": analysis_id,
        "strategies": strategies,
        "recommended": [row["strategy"] for row in rows if row["recommended"]],
        "notice": _repair_notice(parent, rows),
        "note": REPAIR_NOTE,
    }


def _repair_error(code: str, title: str, status: int, detail: str) -> HTTPException:
    return HTTPException(status_code=status,
                         detail=_problem(code, title, status, detail))


@router.post("/{analysis_id}/repairs", response_model=None)
async def run_repairs(
    request: Request,
    analysis_id: str,
    file: UploadFile | None = File(None),
    drop_columns: str = Form("[]"),
    user_id: uuid.UUID | None = Depends(optional_user),
) -> JSONResponse:
    """Run the three F6 repairs against the parent under its seed and folds."""
    try:
        parsed_id = uuid.UUID(analysis_id)
    except ValueError:
        raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")
    key = str(parsed_id)

    repo: Repository = request.app.state.repo
    rate_limit.check_analysis_limit(request, repo, user_id)
    parent = result_cache.get(key)
    stored = False
    if parent is None:
        if user_id is None or repo.get_analysis_owner(parsed_id) != user_id:
            raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")
        parent = repo.get_analysis(parsed_id)
        if parent is None:
            raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")
        stored = True

    # The rows are never stored, so a stored analysis needs its file again.
    if file is not None:
        file_bytes, _file_type, raw_frame, _meta = await validate_and_read_upload(request, file, None)
    else:
        slug = (parent["dataset"].get("sample") or {}).get("slug")
        file_bytes = read_sample(slug) if slug else None
        if file_bytes is None:
            raise _repair_error(
                "repair_file_required", "File needed", 422,
                "Upload the same file again so the repair can be re-run. "
                "FairLens never stores your rows.")
        raw_frame, _meta = read_csv(file_bytes)

    if compute_sha256(file_bytes) != parent["dataset"]["sha256"]:
        raise _repair_error(
            "file_mismatch", "Different file", 422,
            "This file does not match the analysed dataset. Upload the exact file "
            "that produced this report.")

    confirmation = parent["confirmation"]
    outcome = confirmation["outcome"]["column"]
    group = confirmation["groups"]["column"]
    frame, clean_stats = clean(raw_frame)
    validate_clean_shape(frame)
    if outcome not in frame.columns or group not in frame.columns:
        raise _repair_error("file_mismatch", "Different columns", 422,
                            "This file does not have the analysed outcome and group columns.")
    if frame[group].nunique(dropna=True) < 2:
        raise _repair_error("single_value_demographic", "Only one group", 422,
                            f"The demographic column '{group}' must contain at least two values.")

    try:
        requested = json.loads(drop_columns)
        if (not isinstance(requested, list) or len(requested) > 60
                or not all(isinstance(column, str) for column in requested)):
            raise ValueError
    except (json.JSONDecodeError, ValueError):
        raise _repair_error("invalid_drop_columns", "Invalid selection", 422,
                            "drop_columns must be a JSON list of column names.")

    rows = await asyncio.to_thread(repairs.run_all, file_bytes, frame, clean_stats,
                                   parent, requested)

    tokens = {row["strategy"]: secrets.token_urlsafe(24) for row in rows}
    body = _repair_body(key, parent, rows)
    for entry in body["strategies"]:
        entry["download_token"] = tokens[entry["strategy"]]
    repair_cache.put(key, body, {tokens[row["strategy"]]: (row["filename"], row["csv"])
                                 for row in rows})

    if stored:
        repo.delete_children(parsed_id, user_id)
        for row in rows:
            child = row["payload"]
            child["id"] = str(uuid.uuid4())
            repo.create_analysis(child, user_id, parent_id=parsed_id,
                                 repair_strategy=row["strategy"])
        repo.replace_repairs(parsed_id, [
            {name: row[name] for name in ("strategy", "changed_rows", "changed_columns",
                                          "dropped_columns", "parity_after",
                                          "amplification_after", "tpr_gap_after",
                                          "accuracy_after", "verdict_after",
                                          "recommended", "summary")}
            for row in rows
        ])

    return JSONResponse(content=body)


@router.get("/{analysis_id}/repairs")
async def get_repairs(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID | None = Depends(optional_user),
) -> JSONResponse:
    """The last comparison for this analysis, from memory or the database."""
    try:
        parsed_id = uuid.UUID(analysis_id)
    except ValueError:
        raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")
    key = str(parsed_id)

    repo: Repository = request.app.state.repo
    parent = result_cache.get(key)
    owns_stored = user_id is not None and repo.get_analysis_owner(parsed_id) == user_id
    cached = repair_cache.get(key)
    if cached and (parent is not None or owns_stored):
        return JSONResponse(content=cached["body"])

    if parent is None:
        if not owns_stored:
            raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")
        parent = repo.get_analysis(parsed_id)
        if parent is None:
            raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")

    rows = repo.get_repairs(parsed_id)
    return JSONResponse(content=_repair_body(key, parent, rows))


@router.get("/{analysis_id}/repairs/{strategy}/download")
async def download_repair(analysis_id: str, strategy: str, token: str) -> Response:
    """Serve a repaired CSV from the short-lived in-memory store."""
    if strategy not in repairs.LABELS:
        raise _repair_error("not_found", "Not found", 404, "Unknown repair strategy.")
    try:
        parsed_id = uuid.UUID(analysis_id)
    except ValueError:
        raise _repair_error("not_found", "Not found", 404, "No analysis with that id.")

    entry = repair_cache.get(str(parsed_id))
    file = (entry["files"].get(token) if entry else None)
    if file is None:
        raise _repair_error(
            "download_expired", "Download expired", 410,
            "Repaired files are kept for 30 minutes. Run the repairs again to refresh them.")
    filename, data = file
    return Response(content=data, media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"',
                             "Cache-Control": "no-store"})

