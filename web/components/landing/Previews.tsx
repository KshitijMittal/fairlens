"use client";

export function TourPreview({ id }: { id: string }) {
  if (id === "verdict") {
    return (
      <div className="ui" aria-hidden="true">
        <div className="ui__bar">
          <span>Pre-flight report</span>
          <span className="ui__tag">Illustrative</span>
          <span className="ui-state ui-state--warn">Warn</span>
        </div>
        <div className="ui__body">
          <p className="ui__kicker">Verdict</p>
          <p className="ui-verdict__title">
            This data is usable, but there is something you should read first.
          </p>
          <p className="ui-verdict__sub">
            No check failed. One is close enough to the line to inspect before training.
          </p>
          <div className="ui-verdict__grid">
            <div>
              <span>Deciding checks</span>
              <strong>C2 &middot; C3</strong>
            </div>
            <div>
              <span>Groups affected</span>
              <strong>2 groups</strong>
            </div>
            <div>
              <span>Threshold</span>
              <strong>0.80</strong>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (id === "checks") {
    return (
      <div className="ui" aria-hidden="true">
        <div className="ui__bar">
          <span>The five checks</span>
          <span className="ui__tag">Illustrative</span>
        </div>
        <div className="ui__body ui__body--list">
          <div className="ui-check">
            <span className="ui-check__name"><b>C1</b> Historical disparity</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
          <div className="ui-check">
            <span className="ui-check__name"><b>C2</b> Model disparity</span>
            <span className="ui-state ui-state--warn">Warn</span>
          </div>
          <div className="ui-check">
            <span className="ui-check__name"><b>C3</b> Amplification</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
          <div className="ui-check">
            <span className="ui-check__name"><b>C4</b> Equal opportunity</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
          <div className="ui-check">
            <span className="ui-check__name"><b>C5</b> Sample adequacy</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
        </div>
      </div>
    );
  }

  if (id === "stress") {
    return (
      <div className="ui" aria-hidden="true">
        <div className="ui__bar">
          <span>Stress &amp; sensitivity</span>
          <span className="ui__tag">Illustrative</span>
        </div>
        <div className="ui__body">
          <div className="ui-stability">
            <div>
              <span>Verdict stability</span>
              <strong>Holds</strong>
            </div>
            <div className="ui-meter"><span /></div>
            <p>Same verdict in the resampling stress test.</p>
          </div>
          <div className="ui-check">
            <span className="ui-check__name">Definition sensitivity</span>
            <span className="ui-state ui-state--pass">Holds</span>
          </div>
          <div className="ui-check">
            <span className="ui-check__name">Closest check</span>
            <span className="ui-mono">C2</span>
          </div>
        </div>
      </div>
    );
  }

  if (id === "drop") {
    return (
      <div className="ui" aria-hidden="true">
        <div className="ui__bar">
          <span>Confirm columns</span>
          <span className="ui__tag">Illustrative</span>
        </div>
        <div className="ui__body">
          <p className="ui__kicker">loan_approvals.csv</p>
          <p className="ui-verdict__title">Confirm how FairLens should read this file.</p>
          <p className="ui-verdict__sub">
            Nothing is scored until the outcome, its positive value and the group column are
            checked.
          </p>
          <div className="ui-verdict__grid">
            <div>
              <span>Outcome</span>
              <strong>decision</strong>
            </div>
            <div>
              <span>Positive value</span>
              <strong>approved</strong>
            </div>
            <div>
              <span>Group column</span>
              <strong>gender</strong>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ui" aria-hidden="true">
      <div className="ui__bar">
        <span>Repair comparison</span>
        <span className="ui__tag">Illustrative</span>
      </div>
      <div className="ui__body">
        <div className="ui-repair">
          <div className="ui-repair__head">
            <span>Drop sensitive column &amp; proxies</span>
            <span className="ui-mono">re-run</span>
          </div>
          <div className="ui-repair__row">
            <span>Model disparity</span>
            <span className="ui-state ui-state--warn">Warn</span>
            <span className="ui-arrow" aria-hidden="true">&rarr;</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
          <div className="ui-repair__row">
            <span>Amplification</span>
            <span className="ui-state ui-state--pass">Pass</span>
            <span className="ui-arrow" aria-hidden="true">&rarr;</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
          <div className="ui-repair__row">
            <span>Equal opportunity</span>
            <span className="ui-state ui-state--pass">Pass</span>
            <span className="ui-arrow" aria-hidden="true">&rarr;</span>
            <span className="ui-state ui-state--pass">Pass</span>
          </div>
        </div>
        <p className="ui__caption">
          Historical disparity (C1) cannot change by dropping a column.
        </p>
      </div>
    </div>
  );
}

const STAGE_PREVIEWS = ["drop", "checks", "verdict", "stress", "repair"] as const;

export function StagePreview({ stage }: { stage: number }) {
  return <TourPreview id={STAGE_PREVIEWS[stage] ?? "drop"} />;
}
