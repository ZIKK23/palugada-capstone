import {
  Cookie, CupSoda, GraduationCap, Hammer, Package, Palette, Plug, Scissors, Shirt, Sprout, Utensils, WashingMachine, Wrench,
  type LucideIcon,
} from 'lucide-react';

const rules: [RegExp, LucideIcon][] = [
  [/camilan|kue|roti|snack|jajan/i,Cookie], [/makan|kuliner|santap|pangan|catering|katering/i,Utensils], [/minum|kopi/i,CupSoda],
  [/batik|fashion|pakaian|busana|konveksi|jahit/i,Shirt], [/elektronik|listrik/i,Plug], [/tani|sayur|buah|kebun|ternak/i,Sprout],
  [/rias|salon|cantik|cukur|pangkas/i,Scissors], [/didik|les\b|kursus|belajar/i,GraduationCap], [/bangun|renovasi|tukang/i,Hammer],
  [/laundry|cuci/i,WashingMachine], [/kerajinan|anyam|seni|kriya/i,Palette], [/servis|bengkel|motor|otomotif|jasa/i,Wrench],
];

interface CategoryIconProps { category: string; kind?: 'product' | 'service'; size?: number }

const CategoryIcon = ({ category, kind = 'product', size = 24 }: CategoryIconProps) => {
  const Icon = rules.find(([pattern]) => pattern.test(category))?.[1] ?? (kind === 'service' ? Wrench : Package);
  return <Icon size={size} aria-hidden/>;
};

export default CategoryIcon;
