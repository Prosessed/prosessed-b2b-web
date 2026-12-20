const fs = require("fs")
const path = require("path")

const protoPath = path.join(__dirname, "..", "tmp-orders-proto.css")
const outPath = path.join(__dirname, "..", "app", "orders", "my-orders.css")
let css = fs.readFileSync(protoPath, "utf8")

const mapVars = (chunk) =>
  chunk
    .replace(/var\(--text\)/g, "var(--mo-text)")
    .replace(/var\(--muted\)/g, "var(--mo-muted)")
    .replace(/var\(--line\)/g, "var(--mo-line)")
    .replace(/var\(--panel\)/g, "var(--mo-panel)")
    .replace(/var\(--field\)/g, "var(--mo-field)")
    .replace(/var\(--bg\)/g, "var(--mo-bg)")
    .replace(/Inter,sans-serif/g, "inherit,sans-serif")

const prefixMo = (chunk) =>
  chunk.replace(/(^|})(\s*)([^{@}/][^{]*\{)/gm, (m, g1, g2, sel) => {
    const parts = sel.split(",").map((s) => {
      s = s.trim()
      if (!s || s.startsWith("@")) return s
      if (s.startsWith(".dark")) return `.dark .mo ${s.slice(5).trim()}`
      if (s.startsWith(".mo ")) return s
      if (s === "h1") return ".mo h1"
      if (s === "body") return ".mo .body"
      if (s.startsWith(".")) return `.mo ${s}`
      return `.mo ${s}`
    })
    return `${g1}${g2}${parts.join(", ")}`
  })

const start = css.indexOf(".head{")
const layoutStart = css.indexOf("/* ---- layout + filters */")
const previewStart = css.indexOf("/* preview bar")

let chunk = mapVars(css.slice(start, layoutStart))
chunk = prefixMo(chunk)

let layout = mapVars(css.slice(layoutStart, previewStart))
layout = layout.replace(/\.drawer \.side/g, ".mo .body.drawer .side")
layout = layout.replace(/\.drawer \.scrim/g, ".mo .body.drawer .scrim")
layout = layout.replace(/\.nodata/g, ".mo .body.nodata")
layout = prefixMo(layout)

chunk = chunk.replace(
  /@media \(max-width:600px\)\{[^}]*body\{/,
  "@media (max-width:600px){.mo .body{"
)

const header = `/* My Orders — scoped from B2B-My-Orders prototype */
.mo {
  --mo-text: var(--marketplace-text, #111827);
  --mo-muted: var(--marketplace-muted, #6b7280);
  --mo-line: var(--marketplace-line, #e5e7eb);
  --mo-panel: var(--marketplace-panel, #fff);
  --mo-field: var(--marketplace-field, #f6f7f6);
  --mo-bg: var(--marketplace-bg, #f6f7f6);
  color: var(--mo-text);
  font-size: 14px;
  line-height: 1.5;
}
.mo *, .mo *::before, .mo *::after { box-sizing: border-box; }
.mo button, .mo input, .mo select { font-family: inherit; }
.mo a { color: inherit; }
.mo :focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
.mo.mo-page, .mo .mo-shell { max-width: 1240px; margin: 16px auto 0; background: var(--mo-bg); color: var(--mo-text); border: 1px solid #d6dbd7; border-radius: 10px; overflow: clip; }
.mo .body { padding: 22px 28px 36px; }
@media (prefers-reduced-motion: reduce) {
  .mo .stp.now .dot { animation: none !important; }
  .mo .stp:after { transition: none !important; }
  .mo .stp.done .dot { transition: none !important; }
}
`

fs.writeFileSync(outPath, header + chunk + layout)
console.log("Wrote", outPath, "bytes", header.length + chunk.length + layout.length)