
export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Where a distance is measured from. `rough`: only the city the connection reports. */
export interface MeasurePoint extends Coordinates { rough?: boolean }

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string;
  isVerified?: boolean; // New: Verified status
  country?: string;     // New: User country code from IP
  city?: string;        // New: User city from IP
}

export enum Category {
  Electronics = 'Electronics',
  Furniture = 'Furniture',
  Clothing = 'Clothing',
  Books = 'Books',
  Sports = 'Sports',
  Vehicles = 'Vehicles',
  RealEstate = 'RealEstate',
  Services = 'Services',
  Other = 'Other',
}

export enum DeliveryType {
  Meetup = 'meetup',
  Shipping = 'shipping',
  Both = 'both',
}

export type Language = 'zh' | 'en' | 'es';

export type Region = 'MX' | 'US' | 'CN' | 'EU' | 'JP' | 'Global';
export type Currency = 'MXN' | 'USD' | 'CNY' | 'EUR' | 'JPY';

export interface Product {
  id: string;
  seller: User;
  title: string;
  description: string;
  price: number;
  currency: string;
  images: string[];
  category: Category;
  deliveryType: DeliveryType;
  location: Coordinates;
  locationName: string;
  country?: string;  // New: Product country code (e.g., "MX", "US")
  city?: string;     // New: Product city name
  town?: string;     // New: Town/village level
  district?: string; // New: District/suburb level
  location_display_name?: string; // New: Formatted display "City · Town"
  createdAt: number;
  distance?: number;
  /** Measured from the city of the connection, not from a chosen area. */
  distanceIsRough?: boolean;
  isPromoted?: boolean; // New: Boosted status
  status?: 'active' | 'pending_review' | 'rejected' | 'sold' | 'inactive' | 'deleted';
  subcategory?: string; // New: Subcategory identifier (e.g., 'phones', 'cars')
  condition?: 'new' | 'used';
  source_language?: string; // New: 产品发布时的原始语言 (zh/en/es)
  // 预翻译字段
  title_zh?: string;
  title_en?: string;
  title_es?: string;
  description_zh?: string;
  description_en?: string;
  description_es?: string;
}


export interface AISuggestion {
  title: string;
  description: string;
  category: Category;
  suggestedPrice?: number;
  suggestedDeliveryType?: DeliveryType;
}

export interface Message {
  id: string;
  senderId: string;
  text: string;
  timestamp: number;
  isRead: boolean;
}

/** Preview of the most recent message in a conversation (from the conversations list API). */
export interface ConversationLastMessage {
  text: string;
  senderId: string;
  messageType: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  otherUser: User;
  productId: string;
  productTitle: string;
  productImage: string;
  buyerId?: string;
  sellerId?: string;
  messages: Message[];
  lastMessageTime: number;
  lastMessage?: ConversationLastMessage | null;
  /** Messages from the other party that the current user has not read yet. */
  unreadCount?: number;
  /** The person deleted this chat before; only what was written later is shown. */
  cleared?: boolean;
  orderId?: string;
  orderStatus?: string;
}

export type ViewState =
  | { type: 'home' }
  | { type: 'product', productId: string }
  | { type: 'profile' }
  | { type: 'chat-list' }
  | { type: 'chat-window', conversationId: string };

/** The buyer's address as it was when the order was placed. */
export interface ShippingAddress {
  recipient_name?: string;
  phone_number?: string;
  street_address?: string;
  city?: string;
  state?: string;
  zip_code?: string;
  country?: string;
}

export interface Order {
  id: string;
  product_id: string;
  buyer_id: string;
  seller_id: string;
  order_type: 'meetup' | 'shipping';
  payment_method: 'online' | 'cash';
  status: 'pending_payment' | 'paid' | 'escrow_held' | 'meetup_arranged' | 'shipped' | 'delivered' | 'completed' | 'completed_pending_payout' | 'cancelled' | 'disputed' | 'refunded';
  product_amount: number;
  shipping_fee: number;
  platform_fee: number;
  /** Deducted from the seller's payout on orders paid online; absent on older orders. */
  seller_fee?: number | null;
  total_amount: number;
  currency: string;
  meetup_proposal?: {id:string; by:string; location:string; time:string; lat?:number; lng?:number} | null;
  meetup_location?: string;
  meetup_location_lat?: number | null;
  meetup_location_lng?: number | null;
  meetup_time?: string;
  shipping_address?: ShippingAddress | null;
  shipping_carrier?: string | null;
  tracking_number?: string | null;
  created_at: string;
  product?: Product;
  buyer?: User;
  seller?: User;
  buyer_confirmed_at?: string;
  seller_confirmed_at?: string;
}
