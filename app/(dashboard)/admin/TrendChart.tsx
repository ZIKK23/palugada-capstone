'use client';

import { useState } from 'react';
import styles from './decision.module.css';

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  dateKey?: string;
}

export interface TrendRow { date: string }

interface TrendChartProps {
  rows: readonly TrendRow[];
  series: TrendSeries[];
  format?: (value: number) => string;
  axisFormat?: (value: number) => string;
}

const WIDTH = 520;
const HEIGHT = 222;
const LEFT = 45;
const RIGHT = 26;
const TOP = 13;
const BASE = 190;
const shortDate = (date: string) => new Intl.DateTimeFormat('id-ID', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
}).format(new Date(date + 'T00:00:00Z'));
const compact = (value: number) => Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

function scaleMaximum(value: number) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value / 4));
  return Math.ceil(value / (step * 4)) * step * 4;
}

export default function TrendChart({ rows, series, format = compact, axisFormat = compact }: TrendChartProps) {
  const [point, setPoint] = useState<number | null>(null);
  if (!rows.length) return <p className={styles.empty}>Belum ada data untuk grafik.</p>;
  const value = (row: TrendRow, key: string) => Number((row as unknown as Record<string, unknown>)[key]) || 0;
  const max = scaleMaximum(Math.max(1, ...rows.flatMap(row => series.map(item => value(row, item.key)))));
  const inner = WIDTH - LEFT - RIGHT;
  const x = (index: number) => LEFT + inner * (rows.length <= 1 ? .5 : index / (rows.length - 1));
  const y = (amount: number) => BASE - (BASE - TOP) * amount / max;
  const lines = series.map(item => {
    const points = rows.map((row, i) => [x(i), y(value(row, item.key))]);
    const path = points.map(([px, py], i) => (i === 0 ? 'M' : 'L') + px + ',' + py).join(' ');
    return { ...item, path, area: path + ' L' + points.at(-1)![0] + ',' + BASE + ' L' + points[0][0] + ',' + BASE + ' Z' };
  });
  const active = point === null ? null : Math.min(point, rows.length - 1);
  const labelStep = Math.max(1, Math.ceil((rows.length - 1) / 4));

  return <div className={styles.chartWrap}>
    <svg viewBox={'0 0 ' + WIDTH + ' ' + HEIGHT} className={styles.lineChart}
      tabIndex={0} role="img" aria-label="Tren periode kini dan sebelumnya. Gunakan panah kiri dan kanan untuk membaca titik."
      onFocus={() => setPoint(0)} onBlur={() => setPoint(null)}
      onPointerLeave={() => setPoint(null)}
      onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect();
        const relative = ((event.clientX - box.left) / box.width * WIDTH - LEFT) / inner;
        setPoint(Math.max(0, Math.min(rows.length - 1, Math.round(relative * (rows.length - 1)))));
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        setPoint(Math.max(0, Math.min(rows.length - 1, (active ?? 0) + (event.key === 'ArrowRight' ? 1 : -1))));
      }}>
      {[0, 1, 2, 3, 4].map(tick => {
        const amount = max * tick / 4;
        return <g key={tick}>
          <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(amount)} y2={y(amount)} className={styles.gridLine} />
          <text x={LEFT - 8} y={y(amount) + 4} textAnchor="end">{axisFormat(amount)}</text>
        </g>;
      })}
      {lines.map(item => <g key={item.key}>
        {!item.dashed && <path d={item.area} fill={item.color} fillOpacity=".10" />}
        <path d={item.path} stroke={item.color} strokeWidth={item.dashed ? 1.8 : 2.25}
          strokeDasharray={item.dashed ? '5 4' : undefined} fill="none" />
      </g>)}
      {rows.map((row, i) => (i % labelStep === 0 || i === rows.length - 1) && (rows.length - i > 2 || i === rows.length - 1)
        ? <text key={row.date} x={x(i)} y={BASE + 23} textAnchor="middle">{shortDate(row.date)}</text> : null)}
      {active !== null && <g>
        <line x1={x(active)} x2={x(active)} y1={TOP} y2={BASE} className={styles.focusLine} />
        {lines.map(item => <circle key={item.key} cx={x(active)} cy={y(value(rows[active], item.key))} r="3.5" fill={item.color} />)}
      </g>}
    </svg>
    {active !== null && <div className={styles.chartTooltip} role="status"
      style={{ left: Math.min(70, Math.max(4, x(active) / WIDTH * 100 - 10)) + '%' }}>
      {series.map(item => {
        const row = rows[active];
        const pointDate = item.dateKey && (row as unknown as Record<string, unknown>)[item.dateKey];
        return <div key={item.key}><span>{item.label} · {shortDate(typeof pointDate === 'string' ? pointDate : row.date)}</span>
          <strong>{format(value(row, item.key))}</strong></div>;
      })}
    </div>}
  </div>;
}
