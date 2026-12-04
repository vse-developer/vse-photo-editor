import React, { useRef } from 'react';

interface SliderControlProps {
  id: string;
  label: string;
  value: number;
  defaultValue?: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  hasZeroTick?: boolean;
  extraInputClass?: string;
  extraGroupClass?: string;
  displayValue: string;
  onInput: (value: number) => void;
  onCommit: () => void;
  onReset: () => void;
}

export const SliderControl: React.FC<SliderControlProps> = ({
  id,
  label,
  value,
  defaultValue = 0,
  min,
  max,
  step = 1,
  disabled = false,
  hasZeroTick = false,
  extraInputClass = '',
  extraGroupClass = '',
  displayValue,
  onInput,
  onCommit,
  onReset,
}) => {
  const lastTapRef = useRef<number>(0);
  const isModified = Math.abs(value - defaultValue) > 1e-4;

  const handleLabelPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (disabled) return;
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      e.preventDefault();
      lastTapRef.current = 0;
      onReset();
    } else {
      lastTapRef.current = now;
    }
  };

  return (
    <div className={extraGroupClass ? `slider-group ${extraGroupClass}` : 'slider-group'}>
      <div className="slider-header">
        <label
          htmlFor={id}
          className="slider-label"
          onDoubleClick={() => {
            if (!disabled) onReset();
          }}
          onPointerUp={handleLabelPointerUp}
        >
          {label}
        </label>
        <output
          htmlFor={id}
          className={isModified ? 'slider-value is-modified' : 'slider-value'}
          onDoubleClick={() => {
            if (!disabled) onReset();
          }}
          onPointerUp={handleLabelPointerUp}
        >
          {displayValue}
        </output>
      </div>
      <div className="slider-track-wrap">
        {hasZeroTick && <span className="zero-tick" aria-hidden="true" />}
        <input
          type="range"
          id={id}
          className={extraInputClass ? `slider-input ${extraInputClass}` : 'slider-input'}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onInput(Number(e.target.value))}
          onPointerUp={() => {
            if (!disabled) onCommit();
          }}
          onKeyUp={() => {
            if (!disabled) onCommit();
          }}
        />
      </div>
    </div>
  );
};
