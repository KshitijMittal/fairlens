"""Upload guards in TRD 11.2 order (F1-AC2, F12-AC4)."""
import io

import openpyxl
import pytest
from fastapi import UploadFile
from starlette.datastructures import Headers

from app.services import upload
from app.services.upload import MAX_FILE_SIZE, UploadError, validate_and_read_upload


class _Request:
    def __init__(self, headers):
        self.headers = headers


def _file(data: bytes, filename: str, content_type: str) -> UploadFile:
    return UploadFile(io.BytesIO(data), filename=filename,
                      headers=Headers({"content-type": content_type}))


def _csv(rows: int = 60) -> bytes:
    return ("a,b\n" + "".join(f"{i},{i % 3}\n" for i in range(rows))).encode()


def test_clean_shape_guards_post_clean_minimums():
    import pandas as pd

    with pytest.raises(UploadError) as exc:
        upload.validate_clean_shape(pd.DataFrame({"a": [1] * 49, "b": [0, 1] * 24 + [0]}))
    assert exc.value.status_code == 422
    assert exc.value.detail["code"] == "too_few_rows"
    with pytest.raises(UploadError) as exc:
        upload.validate_clean_shape(pd.DataFrame({"a": list(range(60))}))
    assert exc.value.status_code == 422
    assert exc.value.detail["code"] == "too_few_columns"
    upload.validate_clean_shape(pd.DataFrame({"a": [1, 0] * 25, "b": list(range(50))}))


@pytest.mark.asyncio
async def test_missing_content_length_is_411():
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(_Request({}), _file(_csv(), "data.csv", "text/csv"))

    assert exc.value.status_code == 411


@pytest.mark.asyncio
async def test_content_length_over_limit_is_413_before_reading():
    request = _Request({"content-length": str(MAX_FILE_SIZE + 100 * 1024)})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(request, _file(b"x", "data.csv", "text/csv"))

    assert exc.value.status_code == 413


@pytest.mark.asyncio
async def test_stream_cap_is_enforced_when_header_lies(monkeypatch):
    monkeypatch.setattr(upload, "MAX_FILE_SIZE", 10)
    request = _Request({"content-length": "11"})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(request, _file(b"x" * 11, "data.csv", "text/csv"))

    assert exc.value.status_code == 413


@pytest.mark.asyncio
async def test_binary_file_is_415():
    data = b"\x00\x01\x02\x03" * 100
    request = _Request({"content-length": str(len(data))})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(request, _file(data, "data.bin", "application/octet-stream"))

    assert exc.value.status_code == 415


@pytest.mark.asyncio
async def test_latin1_with_0x81_is_accepted():
    data = b"group,decision\n" + b"caf\x81,approved\n" * 60
    request = _Request({"content-length": str(len(data))})
    _bytes, _type, frame, meta = await validate_and_read_upload(
        request, _file(data, "latin1.csv", "text/csv"))
    assert frame.shape == (60, 2)
    assert meta["encoding"] == "latin-1"


@pytest.mark.asyncio
async def test_corrupt_binary_named_csv_is_a_sentence_not_a_crash():
    data = b"\x00\x01\x02\x03" * 100
    request = _Request({"content-length": str(len(data))})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(request, _file(data, "data.csv", "text/csv"))
    assert exc.value.status_code == 415
    detail = exc.value.detail
    assert "traceback" not in str(detail).lower()
    assert str(detail["detail"]) == "The file is not readable text. Upload a CSV or XLSX file."


@pytest.mark.asyncio
async def test_fake_xlsx_error_is_sanitised():
    data = b"PK\x03\x04" + b"not really a workbook" * 20
    request = _Request({"content-length": str(len(data))})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(
            request, _file(data, "fake.xlsx",
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
    assert exc.value.status_code == 415
    assert str(exc.value.detail["detail"]) == (
        "The file is not a valid Excel spreadsheet or is damaged.")


@pytest.mark.asyncio
async def test_over_hard_row_limit_offers_50k_sample(monkeypatch):
    monkeypatch.setattr(upload, "MAX_ROWS", 60)
    data = ("a,b\n" + "".join(f"{i},{i % 3}\n" for i in range(70))).encode()
    request = _Request({"content-length": str(len(data))})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(request, _file(data, "data.csv", "text/csv"))
    assert exc.value.status_code == 422
    assert exc.value.detail["code"] == "too_many_rows"
    assert exc.value.detail["sample_offer"] == {"rows": 50_000}
    assert "50,000" in exc.value.detail["detail"]

    # Accepting the offered sample lets the file through the hard row guard.
    _bytes, _type, frame, _meta = await validate_and_read_upload(
        request, _file(data, "data.csv", "text/csv"), allow_oversize=True)
    assert frame.shape == (70, 2)


@pytest.mark.asyncio
async def test_csv_returns_parsed_frame_and_metadata():
    data = _csv()
    request = _Request({"content-length": str(len(data))})
    file_bytes, file_type, frame, meta = await validate_and_read_upload(
        request, _file(data, "data.csv", "text/csv"))

    assert file_bytes == data
    assert file_type == "csv"
    assert frame.shape == (60, 2)
    assert meta["delimiter"] == ","


def _workbook() -> bytes:
    wb = openpyxl.Workbook()
    first = wb.active
    first.title = "Approvals"
    first.append(["a", "b"])
    for i in range(60):
        first.append([i, i % 3])
    second = wb.create_sheet("Archive")
    second.append(["c", "d"])
    for i in range(60):
        second.append([i * 2, i % 2])
    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


@pytest.mark.asyncio
async def test_xlsx_reads_the_first_sheet_by_default():
    data = _workbook()
    request = _Request({"content-length": str(len(data))})
    _bytes, _type, frame, meta = await validate_and_read_upload(
        request, _file(data, "data.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))

    assert list(frame.columns) == ["a", "b"]
    assert meta["sheet"] == "Approvals"
    assert meta["sheet_names"] == ["Approvals", "Archive"]


@pytest.mark.asyncio
async def test_xlsx_reads_the_named_sheet():
    data = _workbook()
    request = _Request({"content-length": str(len(data))})
    _bytes, _type, frame, meta = await validate_and_read_upload(
        request, _file(data, "data.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        sheet="Archive")

    assert list(frame.columns) == ["c", "d"]
    assert meta["sheet"] == "Archive"


@pytest.mark.asyncio
async def test_xlsx_unknown_sheet_is_422():
    data = _workbook()
    request = _Request({"content-length": str(len(data))})
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(
            request, _file(data, "data.xlsx",
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            sheet="Missing")

    assert exc.value.status_code == 422


@pytest.mark.asyncio
async def test_xlsx_row_and_column_caps_are_enforced_while_streaming(monkeypatch):
    monkeypatch.setattr(upload, "MAX_ROWS", 60)
    monkeypatch.setattr(upload, "MAX_COLUMNS", 2)
    data = _workbook()
    request = _Request({"content-length": str(len(data))})

    _bytes, _type, frame, _meta = await validate_and_read_upload(
        request, _file(data, "data.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
    assert frame.shape == (60, 2)

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["a", "b", "c"])
    for i in range(60):
        ws.append([i, i % 3, i])
    buffer = io.BytesIO()
    wb.save(buffer)
    wide = buffer.getvalue()
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(
            _Request({"content-length": str(len(wide))}),
            _file(wide, "wide.xlsx",
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
    assert exc.value.status_code == 422
    assert exc.value.detail["code"] == "too_many_columns"

    tall_bytes = _workbook_to_bytes(rows=70)
    with pytest.raises(UploadError) as exc:
        await validate_and_read_upload(
            _Request({"content-length": str(len(tall_bytes))}),
            _file(tall_bytes, "tall.xlsx",
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
    assert exc.value.detail["code"] == "too_many_rows"
    assert exc.value.detail["sample_offer"] == {"rows": 50_000}

    _bytes, _type, frame, _meta = await validate_and_read_upload(
        _Request({"content-length": str(len(tall_bytes))}),
        _file(tall_bytes, "tall.xlsx",
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        allow_oversize=True)
    assert frame.shape == (70, 2)


def _workbook_to_bytes(rows: int) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["a", "b"])
    for i in range(rows):
        ws.append([i, i % 3])
    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


@pytest.mark.asyncio
async def test_xlsx_returns_parsed_frame_and_sheet_metadata():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["a", "b"])
    for i in range(60):
        ws.append([i, i % 3])
    buffer = io.BytesIO()
    wb.save(buffer)
    data = buffer.getvalue()

    request = _Request({"content-length": str(len(data))})
    _bytes, file_type, frame, meta = await validate_and_read_upload(
        request, _file(data, "data.xlsx",
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))

    assert file_type == "xlsx"
    assert frame.shape == (60, 2)
    assert meta["sheet"] == "Sheet"
