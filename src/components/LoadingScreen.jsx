import React from "react";

const SEVEN_NATIONS = [
  { id: "pyro", nation: "Natlan", glow: "rgba(239, 121, 56, 0.72)" },
  { id: "hydro", nation: "Fontaine", glow: "rgba(76, 194, 241, 0.78)" },
  { id: "anemo", nation: "Mondstadt", glow: "rgba(116, 194, 168, 0.72)" },
  { id: "electro", nation: "Inazuma", glow: "rgba(175, 142, 193, 0.75)" },
  { id: "dendro", nation: "Sumeru", glow: "rgba(165, 200, 59, 0.72)" },
  { id: "cryo", nation: "Snezhnaya", glow: "rgba(159, 214, 227, 0.75)" },
  { id: "geo", nation: "Liyue", glow: "rgba(250, 182, 50, 0.78)" },
];

export default function LoadingScreen() {
  return (
    <div className="gensensei-loader" role="status" aria-live="polite" aria-label="Loading GenSensei">
      <div className="gensensei-loader-aura" aria-hidden="true" />
      <div className="gensensei-loader-core">
        <div className="gensensei-loader-crest" aria-hidden="true">
          <span className="gensensei-loader-ring outer" />
          <span className="gensensei-loader-ring inner" />
          <img src="/images/celestia-emblem.png" alt="" className="gensensei-loader-emblem" />
        </div>

        <h1 className="gensensei-loader-title">Ascending to Celestia</h1>

        <div className="gensensei-nations-bar" aria-label="Seven Nations Loading">
          {SEVEN_NATIONS.map((n, idx) => (
            <div
              key={n.id}
              className="gensensei-nation-slot"
              style={{ "--i": idx, "--el-glow": n.glow }}
              title={n.nation}
            >
              <img
                src={`/images/elements/${n.id}.svg`}
                alt=""
                className="gensensei-nation-base"
              />
              <img
                src={`/images/elements/${n.id}.svg`}
                alt={n.nation}
                className="gensensei-nation-lit"
              />
            </div>
          ))}
        </div>

        <div className="gensensei-loader-track" aria-hidden="true">
          <div className="gensensei-loader-bar" />
        </div>

        <div className="gensensei-loader-status">
          <span>Loading GenSensei</span>
          <span className="gensensei-loader-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </div>

        <div className="gensensei-loader-tip">
          <img src="/images/elements/hydro.svg" alt="" className="gensensei-tip-icon" />
          <span className="gensensei-tip-badge">Did you know?</span>
          <span className="gensensei-tip-text">Furina is the best Girl!</span>
        </div>
      </div>
    </div>
  );
}
