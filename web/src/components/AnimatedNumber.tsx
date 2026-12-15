import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  showSign?: boolean;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  showSign = false,
  className = '',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    prevRef.current = value;
    const controls = animate(from, value, {
      type: 'spring',
      stiffness: 170,
      damping: 24,
      mass: 0.7,
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value]);

  const formatted = display.toFixed(decimals);
  const sign = showSign && display > 0.001 ? '+' : '';

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {sign}
      {formatted}
      {suffix}
    </span>
  );
}
