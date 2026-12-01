'use client';

import { useId, useRef, useState } from 'react';

// Grafik garis SVG untuk dashboard admin. Dipindah dari RealChart di admin/page.tsx;
// tampilannya sama, tetapi seri, warna, dan format angka kini diatur lewat props.

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
}

export interface TrendRow { date: string }

interface TrendChartProps {
  rows: readonly TrendRow[];
  series: TrendSeries[];
  format?: (value: number) => string;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function dateLabel(date: string, months: string[], withYear: boolean) {
  const parts = date.split('-');
  if (parts.length !== 3) return date;
  const label = `${parseInt(parts[2], 10)} ${months[parseInt(parts[1], 10) - 1]}`;
  return withYear ? `${label} ${parts[0]}` : label;
}

// Batas atas sumbu Y yang dibulatkan, supaya garis bantu tetap angka bulat.
function niceMax(value: number) {
  if (value <= 5) return 5;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => value <= s * 4) ?? magnitude * 10;
  return step * 4;
}

const TrendChart = ({ rows, series, format = (v) => v.toLocaleString('id-ID') }: TrendChartProps) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const gradientId = useId().replace(/:/g, '');

  if (!rows || rows.length === 0) {
    return <div style={{ height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>Belum ada data</div>;
  }

  const paddingX = 40;
  const paddingY = 20;
  const width = 500;
  const height = 220;
  const chartW = width - paddingX * 2;
  const chartH = height - paddingY * 2;

  const valueOf = (row: TrendRow, key: string) => Number((row as unknown as Record<string, unknown>)[key]) || 0;
  const values = (key: string) => rows.map((row) => valueOf(row, key));
  const maxVal = Math.max(...series.flatMap((s) => values(s.key)), 1);
  const roundedMax = niceMax(maxVal);
  const xAt = (index: number) => (rows.length === 1 ? paddingX + chartW / 2 : paddingX + (index / (rows.length - 1)) * chartW);
  const yAt = (value: number) => paddingY + chartH - (value / roundedMax) * chartH;

  const lines = series.map((s, i) => {
    const points = values(s.key).map((v, index) => ({ x: xAt(index), y: yAt(v) }));
    const path = points.map((p, index) => `${index === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const area = `${path} L ${points[points.length - 1].x} ${paddingY + chartH} L ${points[0].x} ${paddingY + chartH} Z`;
    return { ...s, points, path, area, gradient: `${gradientId}-${i}`, primary: i === 0 };
  });

  const labelInterval = Math.max(1, Math.floor(rows.length / 5));
  const labelsX = rows
    .map((row, i) => (i % labelInterval === 0 || i === rows.length - 1 ? { label: dateLabel(row.date, MONTHS_SHORT, false), x: xAt(i) } : null))
    .filter(Boolean) as { label: string; x: number }[];

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((p) => ({ val: Math.round(p * roundedMax), y: paddingY + chartH - p * chartH }));

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    if (!containerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = (e.clientX - rect.left) * (width / rect.width);
    let closestIndex = 0;
    let minDiff = Infinity;
    for (let i = 0; i < rows.length; i++) {
      const diff = Math.abs(xAt(i) - svgX);
      if (diff < minDiff) { minDiff = diff; closestIndex = i; }
    }
    setHoveredIndex(closestIndex);
    const containerRect = containerRef.current.getBoundingClientRect();
    setTooltipPos({ x: e.clientX - containerRect.left, y: e.clientY - containerRect.top - 30 - series.length * 22 });
  };

  const activeRow = hoveredIndex !== null ? rows[hoveredIndex] : null;

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', padding: '10px 0' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredIndex(null)}
      >
        <defs>
          {lines.map((line) => (
            <linearGradient key={line.gradient} id={line.gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={line.color} stopOpacity={line.primary ? 0.25 : 0.2} />
              <stop offset="100%" stopColor={line.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {gridLines.map((line, idx) => (
          <g key={idx}>
            <line
              x1={paddingX} y1={line.y} x2={width - paddingX} y2={line.y}
              stroke="var(--border)" strokeWidth="0.8" strokeDasharray={idx === 0 ? 'none' : '4 4'}
            />
            <text x={paddingX - 10} y={line.y + 4} textAnchor="end" style={{ fontSize: 9, fill: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              {line.val >= 1000 ? `${(line.val / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })}rb` : line.val}
            </text>
          </g>
        ))}

        {lines.map((line) => (
          <path key={`a-${line.key}`} d={line.area} fill={`url(#${line.gradient})`} style={{ transition: 'd 0.3s ease' }} />
        ))}
        {lines.map((line) => (
          <path
            key={`l-${line.key}`} d={line.path} fill="none" stroke={line.color}
            strokeWidth={line.primary ? 2.5 : 2} strokeLinecap="round" strokeLinejoin="round" style={{ transition: 'd 0.3s ease' }}
          />
        ))}

        {labelsX.map((lbl, idx) => (
          <text key={idx} x={lbl.x} y={height - 2} textAnchor="middle" style={{ fontSize: 9.5, fill: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
            {lbl.label}
          </text>
        ))}

        {hoveredIndex !== null && (
          <>
            <line
              x1={xAt(hoveredIndex)} y1={paddingY} x2={xAt(hoveredIndex)} y2={paddingY + chartH}
              stroke="var(--border-strong)" strokeWidth="1.2" strokeDasharray="2 2"
            />
            {lines.map((line) => (
              <circle
                key={`c-${line.key}`} cx={line.points[hoveredIndex].x} cy={line.points[hoveredIndex].y} r="5"
                fill={line.color} stroke="#fff" strokeWidth="2" style={{ filter: 'drop-shadow(0px 2px 4px rgba(0,0,0,0.15))' }}
              />
            ))}
          </>
        )}
      </svg>

      {activeRow && (
        <div
          style={{
            position: 'absolute', left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px`, transform: 'translateX(-50%)',
            background: 'rgba(255, 255, 255, 0.96)', border: '1.5px solid var(--border-strong)', borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-md)', padding: '8px 12px', fontSize: '11.5px', pointerEvents: 'none', zIndex: 1000,
            display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '130px',
            transition: 'left 0.08s ease, top 0.08s ease', backdropFilter: 'blur(4px)',
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--text-primary)', borderBottom: '1px solid var(--border)', paddingBottom: '3px', marginBottom: '2px' }}>
            {dateLabel(activeRow.date, MONTHS_LONG, true)}
          </div>
          {lines.map((line) => (
            <div key={`t-${line.key}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: line.color, display: 'inline-block' }} />
                {line.label}:
              </span>
              <strong style={{ color: 'var(--text-primary)' }}>{format(valueOf(activeRow, line.key))}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TrendChart;
