/* A tiny, decorative Notes board: plain HTML and CSS, no images. */
export default function BoardPreview() {
  return (
    <div className="board-preview" aria-hidden="true">
      <svg className="board-preview-lines" viewBox="0 0 100 60" preserveAspectRatio="none">
        <path d="M27 18 C40 18 44 30 56 30" />
        <path d="M27 20 C34 34 30 44 40 47" />
        <path d="M70 34 C74 42 72 46 66 48" />
      </svg>
      <div className="bp-card bp-character" style={{ left: "4%", top: "10%" }}>
        <span className="bp-face" />
        <b>Mara</b>
        <i>the thief</i>
      </div>
      <div className="bp-card bp-place" style={{ left: "55%", top: "14%" }}>
        <b>Glass City</b>
        <i>where it starts</i>
      </div>
      <div className="bp-card bp-plot" style={{ left: "38%", top: "62%" }}>
        <b>Ch. 1</b>
        <i>the heist goes wrong</i>
      </div>
      <div className="bp-note" style={{ left: "6%", top: "64%" }}>secret: she’s the heir</div>
    </div>
  );
}
