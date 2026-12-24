import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Tv,
  Wifi,
  Cloud,
  Gamepad2,
  BookOpen,
  Dumbbell,
  Film,
  Flower2,
  Headphones,
  Zap,
  Wallet,
  Landmark,
  Car,
  Utensils,
  Heart,
  House,
  Briefcase,
  ShoppingBag,
  Star,
  Coins,
  Gift,
  Receipt,
  Music,
  CreditCard,
  Smartphone,
  X,
  Plane,
  Train,
  Coffee,
  GraduationCap,
  ShoppingCart,
} from "lucide-react";
import { create } from "zustand";
import { useForm } from "react-hook-form";
import { display, raw, type Currency } from "./domain";
const icons = {
  Wallet,
  Bank: Landmark,
  Card: CreditCard,
  Phone: Smartphone,
  Coins,
  Car,
  Utensils,
  Heart,
  Home: House,
  Briefcase,
  Bag: ShoppingBag,
  Star,
  Gift,
  Receipt,
  Music,
  Plane,
  Train,
  Coffee,
  Education: GraduationCap,
  Groceries: ShoppingCart,
  Tv,
  Wifi,
  Cloud,
  Gamepad2,
  BookOpen,
  Dumbbell,
  Film,
  Flower2,
  Headphones,
  Zap,
};
export const iconNames = Object.keys(icons);
export function Icon({ item }: { item: { icon: string; color: string } }) {
  const I = Object.hasOwn(icons, item.icon)
    ? icons[item.icon as keyof typeof icons]
    : Wallet;
  return (
    <span className="badge" style={{ background: item.color }}>
      <I size={20} />
    </span>
  );
}
export const useUI = create<{ hidden: boolean }>(() => ({ hidden: false }));
export function Money({ n, c }: { n: number; c: Currency }) {
  const hidden = useUI((s) => s.hidden);
  return <span className="money">{hidden ? "••••••" : display(n, c)}</span>;
}
export function Form({
  children,
  submit,
  label = "Save",
}: {
  children?: ReactNode;
  submit: (form: FormData) => void | Promise<void>;
  label?: string;
}) {
  const {
    handleSubmit,
    formState: { isSubmitting },
  } = useForm();
  const [err, error] = useState(""),
    pending = useRef(false);
  return (
    <form
      onSubmit={handleSubmit(async (_, e) => {
        if (pending.current) return;
        pending.current = true;
        try {
          error("");
          await submit(new FormData(e!.target));
        } catch (ex) {
          error(
            ex instanceof Error ? ex.message : "Save failed. Check storage.",
          );
        } finally {
          pending.current = false;
        }
      })}
    >
      {children}
      {err && <p role="alert">{err}</p>}
      <button disabled={isSubmitting} className="primary">
        {isSubmitting ? "Working…" : label}
      </button>
    </form>
  );
}
export function Select({
  label,
  name,
  values,
  value,
  change,
}: {
  label: string;
  name: string;
  values: readonly (string | [string, string])[];
  value?: string;
  change?: (s: string) => void;
}) {
  return (
    <label>
      {label}
      <select
        name={name}
        defaultValue={value}
        onChange={(e) => change?.(e.target.value)}
      >
        {values.map((v) => {
          const [k, n] = typeof v === "string" ? [v, v] : v;
          return (
            <option key={k} value={k}>
              {n}
            </option>
          );
        })}
      </select>
    </label>
  );
}
export function Amount({
  label = "Amount",
  name = "amount",
  c,
  n,
  optional = false,
}: {
  label?: string;
  name?: string;
  c: Currency;
  n?: number;
  optional?: boolean;
}) {
  const hidden = useUI((s) => s.hidden);
  return (
    <label>
      {label} ({c})
      <input
        type={hidden ? "password" : "text"}
        name={name}
        defaultValue={n === undefined ? "" : raw(n, c)}
        required={!optional}
        inputMode={c === "IDR" ? "numeric" : "decimal"}
        placeholder="0"
        autoComplete="off"
      />
    </label>
  );
}
export const get = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row sticky top-0 z-10">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
