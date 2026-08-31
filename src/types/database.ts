export type UserRole = "manager" | "seller";

export interface Shop {
  id: string;
  name: string;
  location: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  role: UserRole;
  shop_id: string | null;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  shop_id: string;
  item_name: string;
  type: string;
  quantity: number;
  price: number;
  tags: string[];
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalesProof {
  id: string;
  inventory_id: string;
  seller_id: string;
  proof_url: string;
  status: "pending_review" | "approved" | "rejected";
  sale_price: number;
  notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  // Joined fields (optional)
  inventory?: InventoryItem;
  seller?: UserProfile;
}

export interface AnalyzedProduct {
  itemName: string;
  type: string;
  labels: string[];
  barcodes?: string[];
}
