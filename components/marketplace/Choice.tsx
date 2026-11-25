import styles from './checkout.module.css';

interface ChoiceProps {
  legend: string; name: string; value?: string; disabled?: boolean;
  choices: { value: string; label: string; note?: string }[];
  onChange: (value: string) => void;
}

/** Pilihan tunggal berbentuk kartu; tetap radio asli supaya bisa dipakai lewat keyboard. */
const Choice = ({ legend, name, value, disabled, choices, onChange }: ChoiceProps) => choices.length === 0 ? null
  : <fieldset className={styles.choice} disabled={disabled}><legend>{legend}</legend>
    <div>{choices.map(choice => <label key={choice.value}>
      <input type="radio" name={name} checked={value === choice.value} onChange={() => onChange(choice.value)}/>
      <span><strong>{choice.label}</strong>{choice.note && <small>{choice.note}</small>}</span>
    </label>)}</div>
  </fieldset>;

export default Choice;
