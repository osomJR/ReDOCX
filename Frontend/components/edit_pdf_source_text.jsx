"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { sourceFontFamily, sourceFontAppearance, sourceStyledRuns } from "@/lib/edit_pdf_source";

function baselineOffset(family, size, lineHeight) {
  const box = document.createElement("div");
  const marker = document.createElement("span");
  Object.assign(box.style, { position: "absolute", visibility: "hidden", left: "-10000px",
    fontFamily: family, fontSize: `${size}px`, lineHeight: `${lineHeight}px`, whiteSpace: "nowrap" });
  box.appendChild(document.createTextNode("Mg"));
  Object.assign(marker.style, { display: "inline-block", width: "0", height: "0", verticalAlign: "baseline" });
  box.appendChild(marker);
  document.body.appendChild(box);
  const result = marker.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.remove();
  return result;
}

export default function SourceTextBlock({ block, item, profile, pageMetrics, active, enabled,
  onBegin, onChange, onFinish, copy, inserted = false }) {
  const editorRef = useRef(null);
  const composingRef = useRef(false);
  const caretPointRef = useRef(null);
  const [baseline, setBaseline] = useState(0);
  const [draftHeight, setDraftHeight] = useState(0);
  const [inkBounds, setInkBounds] = useState(null);
  const value = item?.text ?? block.text;
  const rectangle = inserted ? item.rectangle : block.rectangle;
  const font = profile.fonts.find((candidate) => candidate.key === block.font_key);
  const family = sourceFontFamily(font);
  const scale = pageMetrics.width / profile.width;
  const format = inserted ? {} : (item?.sourceFormat || {});
  const fontScale = Number(format.font_scale || 1);
  const lineScale = fontScale * Number(format.line_spacing_scale || 1);
  const fontSize = block.font_size * scale * fontScale;
  const lineHeight = block.line_height * scale * lineScale;
  const horizontalScale = Number(block.horizontal_scale) || 1;
  const modified = inserted || Boolean(item);
  const angle = Number(block.angle) || 0;
  const x = rectangle.x * pageMetrics.width;
  const y = rectangle.y * pageMetrics.height;
  const originalHeight = rectangle.height * pageMetrics.height;
  const localWidth = inserted ? rectangle.width * pageMetrics.width : (format.width_scale ? Math.min(block.layout_width * scale * format.width_scale, pageMetrics.width * (1 - (block.origin?.x ?? rectangle.x))) : block.layout_width * scale);
  const limitHeight = inserted ? rectangle.height * pageMetrics.height : (format.height_scale ? Math.min(block.max_height * scale * format.height_scale, pageMetrics.height * (1 - rectangle.y)) : block.max_height * scale);


  useLayoutEffect(() => {
    setBaseline(baselineOffset(family, fontSize, lineHeight));
  }, [family, fontSize, lineHeight]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || composingRef.current) return;
    const existing = editor.innerText.replace(/\r\n?/g, "\n");
    if (existing !== value || (!active && !inserted)) {
      // DOM text only. PDF content and pasted text are never interpreted as HTML.
      // Restore mixed runs after blur too: replacing an entire paragraph with
      // plain pasted text can discard DOM spans. Leave the live caret / IME and
      // native input undo untouched while the user is actively typing.
      if (!inserted) {
        editor.replaceChildren(...sourceStyledRuns(block, value).map((run) => {
          const span = document.createElement("span");
          span.textContent = run.text;
          const runFont = profile.fonts.find((candidate) => candidate.key === run.font_key);
          span.style.fontFamily = sourceFontFamily(runFont);
          Object.assign(span.style, sourceFontAppearance(runFont));
          span.style.fontSize = `${run.font_size * scale * fontScale}px`;
          span.style.color = format.color_hex || run.color;
          span.style.opacity = String(run.opacity ?? 1);
          if (run.horizontal_scale && Math.abs(run.horizontal_scale - horizontalScale) > 0.005) {
            span.style.display = "inline-block";
            span.style.transformOrigin = "left center";
            span.style.transform = "scaleX(" + (run.horizontal_scale / horizontalScale) + ")";
          }
          if (run.baseline_shift) { span.style.position = "relative"; span.style.top = `${run.baseline_shift * scale * fontScale}px`; }
          return span;
        }));
      } else {
        editor.replaceChildren(document.createTextNode(value));
      }
    }
    setDraftHeight(editor.scrollHeight);
    const range = document.createRange();
    range.selectNodeContents(editor);
    const bounds = range.getBoundingClientRect();
    const frame = editor.closest("[data-source-editor]")?.parentElement?.getBoundingClientRect();
    if (frame && bounds.width && bounds.height) setInkBounds({
      left:bounds.left-frame.left,top:bounds.top-frame.top,right:bounds.right-frame.left,bottom:bounds.bottom-frame.top,
    });
  }, [value, active, localWidth, fontSize, lineHeight, format.color_hex, block, fontScale, horizontalScale, inserted, profile.fonts, scale]);

  useLayoutEffect(() => {
    if (!active || !editorRef.current) return;
    editorRef.current.focus({ preventScroll: true });
    const selection = window.getSelection();
    const point = caretPointRef.current;
    caretPointRef.current = null;
    if (point && selection) {
      const caret = document.caretPositionFromPoint?.(point.x,point.y);
      const range = caret ? document.createRange() : document.caretRangeFromPoint?.(point.x,point.y);
      if (caret) { range.setStart(caret.offsetNode,caret.offset); range.collapse(true); }
      if (range && editorRef.current.contains(range.startContainer)) {
        selection.removeAllRanges(); selection.addRange(range); return;
      }
    }
    if (selection && !editorRef.current.contains(selection.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(editorRef.current);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }, [active]);

  if (!modified && !active) {
    return (
      <button type="button" disabled={!enabled || !block.editable}
        aria-label={`${copy.editText}: ${block.text.slice(0, 80)}`}
        title={block.editable ? `${block.font_name} · ${block.font_size.toFixed(2)} pt` : (copy[block.reason] || copy.readonly)}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => { event.stopPropagation(); caretPointRef.current={x:event.clientX,y:event.clientY}; onBegin(block); }}
        className="absolute z-10 cursor-text border border-transparent bg-transparent text-left hover:border-blue-400/70 hover:bg-blue-400/5 focus:border-blue-500 focus:outline-none disabled:cursor-default"
        style={{ left: `${rectangle.x * 100}%`, top: `${rectangle.y * 100}%`,
          width: `${rectangle.width * 100}%`, height: `${rectangle.height * 100}%` }} />
    );
  }

  // The backing image has only safely editable text removed. It preserves
  // colored paper, photographs, tables and vector graphics behind the text.
  const originX = inserted ? x : (block.origin?.x ?? rectangle.x) * pageMetrics.width;
  const originY = inserted ? y + (font?.ascender ?? block.baseline_offset/block.font_size)*fontSize : (block.origin?.y ?? rectangle.y) * pageMetrics.height;
  const radians = angle * Math.PI / 180;
  const corners = inkBounds ? [{x:inkBounds.left,y:inkBounds.top},{x:inkBounds.right,y:inkBounds.bottom}] :
    [[0,-baseline],[rectangle.width*pageMetrics.width,-baseline],[0,originalHeight-baseline],[rectangle.width*pageMetrics.width,originalHeight-baseline]].map(([u,v]) =>
      ({x:originX+Math.cos(radians)*u-Math.sin(radians)*v,y:originY+Math.sin(radians)*u+Math.cos(radians)*v}));
  const maskX = Math.min(x,...corners.map((point) => point.x));
  const maskY = Math.min(y,...corners.map((point) => point.y));
  const maskWidth = Math.max(x+rectangle.width*pageMetrics.width,...corners.map((point) => point.x))-maskX;
  const maskHeight = Math.max(y+originalHeight,...corners.map((point) => point.y))-maskY;
  // The PDF lays out baseline intervals and one final font size. The
  // browser includes the final line's leading in scrollHeight as well.
  const overflow = draftHeight - lineHeight + fontSize > limitHeight + 1;
  const fonts = (profile.fonts || []).filter(font => block.spans?.some(run => run.font_key === font.key) || font.key === block.font_key);
  const missingGlyph = fonts.length > 0 && Array.from(new Set(value)).some(character => {
    if (/\s/u.test(character)) return false;
    const point = character.codePointAt(0);
    return !fonts.some(font => font.coverage?.some(([a, b]) => point >= a && point <= b) || font.codepoints?.includes(point));
  });
  return (
    <div data-source-editor="true" className="absolute z-20"
      onPointerDown={(event) => event.stopPropagation()}
      style={{ left: maskX, top: maskY, width: maskWidth, height:maskHeight, pointerEvents:"none" }}>
      {!inserted && (block.line_rectangles?.length ? block.line_rectangles : [rectangle]).map((line, index) =>
        <div key={index} aria-hidden="true" style={{ position:"absolute", pointerEvents:"none",
          left:line.x*pageMetrics.width-maskX, top:line.y*pageMetrics.height-maskY,
          width:line.width*pageMetrics.width, height:line.height*pageMetrics.height,
          backgroundImage:`url("${profile.background}")`, backgroundSize:`${pageMetrics.width}px ${pageMetrics.height}px`,
          backgroundPosition:`${-line.x*pageMetrics.width}px ${-line.y*pageMetrics.height}px`, backgroundRepeat:"no-repeat" }} />)}
      <div ref={editorRef} tabIndex={enabled ? 0 : -1} role="textbox" aria-multiline="true" aria-label={copy.directText}
        contentEditable={active && enabled ? "plaintext-only" : false} suppressContentEditableWarning
        spellCheck={false} data-placeholder={inserted ? copy.insertPlaceholder : undefined}
        className="absolute cursor-text outline-none focus:ring-1 focus:ring-blue-500/60 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
        style={{ left: originX-maskX, top: originY-baseline-maskY, width: localWidth/horizontalScale,
          minHeight: lineHeight, maxHeight: limitHeight, color: format.color_hex || block.color,
          pointerEvents: enabled ? "auto" : "none",
          opacity: inserted ? block.spans?.[0]?.opacity ?? 1 : 1, fontFamily: family, ...sourceFontAppearance(font), fontSize, lineHeight: `${lineHeight}px`,
          textAlign:inserted ? "left" : block.alignment || "left", textIndent:(inserted ? 0 : block.first_indent || 0)*scale/horizontalScale,
          whiteSpace: "pre-wrap", overflowWrap: "anywhere", padding: 0, margin: 0,
          transform: angle || horizontalScale !== 1 ? `rotate(${angle}deg) scaleX(${horizontalScale})` : undefined,
          transformOrigin: `0 ${baseline}px`, boxSizing: "border-box" }}
        onClick={() => { if (enabled && !active) onBegin(block, item); }}
        onCompositionStart={() => { composingRef.current = true; }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          onChange(block, event.currentTarget.innerText.replace(/\r\n?/g, "\n"), item);
        }}
        onInput={(event) => {
          setDraftHeight(event.currentTarget.scrollHeight);
          if (!composingRef.current) onChange(block, event.currentTarget.innerText.replace(/\r\n?/g, "\n"), item);
        }}
        onPaste={(event) => {
          if (event.clipboardData.getData("text/plain").length + value.length > 100_000) event.preventDefault();
        }}
        onBlur={onFinish}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (!active && enabled && event.key === "Enter") {event.preventDefault();onBegin(block,item);return;}
          if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key === "Enter")) {
            event.preventDefault(); event.currentTarget.blur();
          }
          event.stopPropagation();
        }} />
      {overflow || missingGlyph ? <span role="alert" className={`absolute left-0 top-full mt-1 max-w-sm rounded-lg px-2 py-1 text-xs ${overflow ? "bg-red-950 text-red-100" : "bg-amber-950 text-amber-100"}`}>{overflow ? copy.SOURCE_TEXT_OVERFLOW : copy.fontFallback}</span> : null}
    </div>
  );
}

export function SourceTextInspector({ block, copy, onRestore, changed, format = {}, canFormat = false, onFormat }) {
  const ratios = [
    ["font_scale", copy.fontScale, [0.5, 0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2]],
    ["line_spacing_scale", copy.lineScale, [0.8, 0.9, 1, 1.1, 1.25, 1.5]],
    ["width_scale", copy.boxWidth, [0.5, 0.75, 1, 1.25, 1.5, 2, 3]],
    ["height_scale", copy.boxHeight, [0.5, 0.75, 1, 1.25, 1.5, 2, 3]],
  ];
  return <section className="rounded-2xl border app-surface-strong p-4" aria-label={copy.sourceStyle}>
    <p className="text-xs font-semibold uppercase tracking-wider app-text-soft">{copy.sourceStyle}</p>
    <p className="mt-2 text-sm font-medium app-text">{copy.automatic}</p>
    {block ? <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
      <dt className="app-text-muted">{copy.matchingFont}</dt><dd className="app-text">{block.font_name}</dd>
      <dt className="app-text-muted">{copy.size}</dt><dd className="app-text">{block.font_size.toFixed(2)} pt</dd>
      <dt className="app-text-muted">{copy.spacing}</dt><dd className="app-text">{block.line_height.toFixed(2)} pt</dd>
    </dl> : null}
    {canFormat ? <div className="mt-4 space-y-3 border-t pt-3">
      <p className="text-sm font-semibold app-text">{copy.formatting}</p>
      {ratios.map(([key,label,values]) => <label key={key} className="flex items-center justify-between gap-3 text-xs app-text-muted">
        <span>{label}</span><select className="rounded-lg border app-surface px-2 py-1.5 app-text" value={format[key] || 1}
          onChange={(event) => onFormat?.({ [key]: Number(event.target.value) })}>
          {values.map((ratio) => <option key={ratio} value={ratio}>{key === "font_scale" ? `${(block.font_size * ratio).toFixed(1)} pt` : `${Math.round(ratio*100)}%`}</option>)}
        </select>
      </label>)}
      <label className="flex items-center justify-between gap-3 text-xs app-text-muted">{copy.textColor}
        <input type="color" value={format.color_hex || block.color} onChange={(event) => onFormat?.({ color_hex:event.target.value })} />
      </label>
      <button type="button" disabled={!Object.keys(format).length} onClick={() => onFormat?.(null)} className="rounded-lg border app-surface px-2 py-1.5 text-xs app-text disabled:opacity-40">{copy.originalStyle}</button>
      <p className="text-xs leading-5 app-text-muted">{copy.formattingHelp}</p>
    </div> : null}
    <p className="mt-4 text-xs leading-5 app-text-muted">{copy.preserve}</p>
    {changed ? <button type="button" onClick={onRestore} className="mt-4 rounded-xl border app-surface px-3 py-2 text-xs font-semibold app-text">{copy.restored}</button> : null}
  </section>;
}
