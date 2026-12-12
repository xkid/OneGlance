import React, { useState, useRef, useEffect } from 'react';
import { RotateCw, Sparkles, Check, X } from 'lucide-react';

interface ReceiptCropModalProps {
  imageSrc: string;
  title?: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

type DragMode = 'move' | 'tl' | 'tr' | 'bl' | 'br' | null;

export const ReceiptCropModal: React.FC<ReceiptCropModalProps> = ({
  imageSrc,
  title = 'Crop Receipt',
  onCancel,
  onConfirm,
}) => {
  const [workingSrc, setWorkingSrc] = useState<string>(imageSrc);
  const [enhanceDoc, setEnhanceDoc] = useState<boolean>(false);
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: { x: number; y: number; w: number; h: number };
  }>({ mode: null, startX: 0, startY: 0, startCrop: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } });

  useEffect(() => {
    setWorkingSrc(imageSrc);
    setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  }, [imageSrc]);

  const handleRotate90 = async () => {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Rotate load failed'));
      img.src = workingSrc;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.height;
    canvas.height = img.width;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
    }
    setWorkingSrc(canvas.toDataURL('image/jpeg', 0.9));
    setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  };

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const { mode, startX, startY, startCrop } = dragRef.current;
    if (!mode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (e.clientX - startX) / rect.width;
    const dy = (e.clientY - startY) / rect.height;
    const minSize = 0.12;

    if (mode === 'move') {
      const nx = Math.max(0, Math.min(1 - startCrop.w, startCrop.x + dx));
      const ny = Math.max(0, Math.min(1 - startCrop.h, startCrop.y + dy));
      setCrop({ ...startCrop, x: nx, y: ny });
    } else if (mode === 'tl') {
      const nx = Math.max(0, Math.min(startCrop.x + startCrop.w - minSize, startCrop.x + dx));
      const ny = Math.max(0, Math.min(startCrop.y + startCrop.h - minSize, startCrop.y + dy));
      setCrop({
        x: nx,
        y: ny,
        w: startCrop.x + startCrop.w - nx,
        h: startCrop.y + startCrop.h - ny,
      });
    } else if (mode === 'tr') {
      const nw = Math.max(minSize, Math.min(1 - startCrop.x, startCrop.w + dx));
      const ny = Math.max(0, Math.min(startCrop.y + startCrop.h - minSize, startCrop.y + dy));
      setCrop({
        x: startCrop.x,
        y: ny,
        w: nw,
        h: startCrop.y + startCrop.h - ny,
      });
    } else if (mode === 'bl') {
      const nx = Math.max(0, Math.min(startCrop.x + startCrop.w - minSize, startCrop.x + dx));
      const nh = Math.max(minSize, Math.min(1 - startCrop.y, startCrop.h + dy));
      setCrop({
        x: nx,
        y: startCrop.y,
        w: startCrop.x + startCrop.w - nx,
        h: nh,
      });
    } else if (mode === 'br') {
      const nw = Math.max(minSize, Math.min(1 - startCrop.x, startCrop.w + dx));
      const nh = Math.max(minSize, Math.min(1 - startCrop.y, startCrop.h + dy));
      setCrop({
        x: startCrop.x,
        y: startCrop.y,
        w: nw,
        h: nh,
      });
    }
  };

  const endDrag = () => {
    dragRef.current.mode = null;
  };

  const handleApply = async () => {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Crop export failed'));
      img.src = workingSrc;
    });

    const sx = Math.round(crop.x * img.naturalWidth);
    const sy = Math.round(crop.y * img.naturalHeight);
    const sw = Math.max(10, Math.round(crop.w * img.naturalWidth));
    const sh = Math.max(10, Math.round(crop.h * img.naturalHeight));

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (enhanceDoc) {
        ctx.filter = 'grayscale(100%) contrast(155%) brightness(108%)';
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    }
    const result = canvas.toDataURL('image/jpeg', enhanceDoc ? 0.72 : 0.78);
    onConfirm(result);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex flex-col justify-between p-3 sm:p-6 select-none">
      {/* Header */}
      <div className="flex items-center justify-between text-white max-w-md w-full mx-auto pb-2">
        <span className="font-bold text-sm">{title}</span>
        <button type="button" onClick={onCancel} className="p-1.5 text-gray-300 hover:text-white rounded-full">
          <X size={22} />
        </button>
      </div>

      {/* Interactive Crop Stage */}
      <div className="flex-1 flex items-center justify-center overflow-hidden my-2">
        <div
          ref={containerRef}
          className="relative inline-block max-h-[62vh] max-w-full touch-none"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <img
            ref={imgRef}
            src={workingSrc}
            alt="Crop preview"
            draggable={false}
            className="block max-h-[62vh] max-w-[92vw] sm:max-w-md object-contain rounded"
            style={enhanceDoc ? { filter: 'grayscale(100%) contrast(155%) brightness(108%)' } : undefined}
          />

          {/* Dimmed outside regions via box-shadow */}
          <div
            onPointerDown={(e) => startDrag('move', e)}
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
            }}
            className="absolute border-2 border-white cursor-move touch-none"
          >
            {/* Subtle rule-of-thirds grid */}
            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-40">
              <div className="border-r border-b border-white/60" />
              <div className="border-r border-b border-white/60" />
              <div className="border-b border-white/60" />
              <div className="border-r border-b border-white/60" />
              <div className="border-r border-b border-white/60" />
              <div className="border-b border-white/60" />
              <div className="border-r border-white/60" />
              <div className="border-r border-white/60" />
              <div />
            </div>

            {/* 4 Touch-friendly Corner Handles */}
            <div
              onPointerDown={(e) => startDrag('tl', e)}
              className="absolute -top-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize touch-none"
            >
              <div className="w-4 h-4 bg-white border-2 border-ios-blue rounded-full shadow" />
            </div>
            <div
              onPointerDown={(e) => startDrag('tr', e)}
              className="absolute -top-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize touch-none"
            >
              <div className="w-4 h-4 bg-white border-2 border-ios-blue rounded-full shadow" />
            </div>
            <div
              onPointerDown={(e) => startDrag('bl', e)}
              className="absolute -bottom-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize touch-none"
            >
              <div className="w-4 h-4 bg-white border-2 border-ios-blue rounded-full shadow" />
            </div>
            <div
              onPointerDown={(e) => startDrag('br', e)}
              className="absolute -bottom-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize touch-none"
            >
              <div className="w-4 h-4 bg-white border-2 border-ios-blue rounded-full shadow" />
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="max-w-md w-full mx-auto space-y-2.5 pt-2">
        <p className="text-[11px] text-gray-300 text-center">Drag corners to frame only the receipt</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleRotate90}
            className="flex-1 py-2.5 px-3 rounded-xl bg-white/15 text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-white/25"
          >
            <RotateCw size={15} /> Rotate 90°
          </button>
          <button
            type="button"
            onClick={() => setEnhanceDoc((v) => !v)}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              enhanceDoc
                ? 'bg-emerald-500 text-white'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <Sparkles size={15} /> {enhanceDoc ? 'B&W Enhanced' : 'Doc Enhance'}
          </button>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-gray-700 text-white text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="flex-1 py-2.5 rounded-xl bg-ios-blue text-white text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Check size={17} /> Use Receipt
          </button>
        </div>
      </div>
    </div>
  );
};
