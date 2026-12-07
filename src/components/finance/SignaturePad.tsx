"use client";
import { useRef, useState } from "react";

export default function SignaturePad({ disabled, onChange }: { disabled?: boolean; onChange: (value: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false), points = useRef(0);
  const [hasInk, setHasInk] = useState(false);
  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!, rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return; drawing.current = true; points.current++;
    event.currentTarget.setPointerCapture(event.pointerId);
    const context = event.currentTarget.getContext("2d")!, point = position(event);
    context.beginPath(); context.moveTo(point.x, point.y);
  }
  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || disabled) return;
    const context = event.currentTarget.getContext("2d")!, point = position(event);
    context.lineWidth = 5; context.lineCap = "round"; context.lineJoin = "round"; context.strokeStyle = "#123f86";
    context.lineTo(point.x, point.y); context.stroke(); points.current++;
    if (points.current > 12) { setHasInk(true); onChange(event.currentTarget.toDataURL("image/png")); }
  }
  function end(event: React.PointerEvent<HTMLCanvasElement>) { drawing.current = false; if (hasInk) onChange(event.currentTarget.toDataURL("image/png")); }
  function clear() { const canvas = canvasRef.current!; canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height); points.current = 0; setHasInk(false); onChange(null); }
  return <div className="qf-signature-pad"><div className="qf-signature-pad-head"><div><strong>Votre signature manuscrite</strong><small>Signez avec la souris, le doigt ou un stylet.</small></div><button type="button" className="rq-button" disabled={disabled || !hasInk} onClick={clear}>Effacer</button></div><canvas ref={canvasRef} width={900} height={280} aria-label="Zone de signature manuscrite" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} /><small className="qf-signature-hint">La signature doit contenir un tracé suffisamment lisible et étendu.</small></div>;
}
