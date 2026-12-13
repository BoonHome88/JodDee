export type TransactionType = "income" | "expense";
export type Role = "owner" | "admin" | "member";
export type Lang = "th" | "en";
export type Theme = "light" | "dark";

export type Transaction = {
  id: string;
  household_id: string;
  created_by: string;
  updated_by?: string | null;
  type: TransactionType;
  amount: number;
  title: string;
  category_id: string | null;
  note: string | null;
  transaction_date: string;
  created_at: string;
  category?: { name: string; icon: string } | null;
  member?: { display_name: string } | null;
};

export type Category = {
  id: string;
  household_id: string;
  kind: TransactionType;
  name_th: string;
  name_en: string;
  icon: string | null;
  color?: string | null;
  is_active: boolean;
  name: string;
  type: TransactionType;
};

export type Household = { id: string; name: string };

export type Member = {
  user_id: string;
  role: Role;
  joined_at: string;
  display_name: string;
  is_self: boolean;
};

export type TransactionDraft = {
  kind: TransactionType;
  amount: number;
  title: string;
  category_id: string | null;
  transaction_date: string;
  note: string | null;
};
