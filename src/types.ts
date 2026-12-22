export type Language = 'ar' | 'en';

export type NavTab = 'reels' | 'shop' | 'publish' | 'seo' | 'profile';

export type LinkCategory = 'store' | 'cpagrip' | 'app' | 'website' | 'unverified';

export interface LinkVerificationResult {
  isValid: boolean;
  isVerified: boolean;
  category: LinkCategory;
  hostname: string;
  labelAr: string;
  labelEn: string;
}

export type DeviceType = 'mobile' | 'tablet' | 'desktop';

export interface DeviceInfo {
  deviceId: string;
  shortId: string;
  deviceType: DeviceType;
  os: string;
  browser: string;
  model: string;
  label: string;
  screen?: string;
  isTouch?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  photoURL: string;
  bio: string;
  role: 'user' | 'moderator' | 'admin';
  followersCount: number;
  followingIds: string[];
  savedReelIds: string[];
  extraClickCredits: number;
  totalWithdrawnUsd: number;
  deviceInfo?: DeviceInfo;
  lastLoginAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface ReelPost {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  authorVerified?: boolean;
  videoUrl: string;
  posterUrl?: string;
  caption: string;
  country: string; // ISO code or 'GLOBAL'
  category: string;
  productTitle: string;
  productImage: string;
  promoCode?: string;
  productUrl: string;
  linkType: LinkCategory;
  isVerifiedLink: boolean;
  // TikTok Shop fields (optional so existing Firestore docs remain valid)
  priceUsd?: number;
  originalPriceUsd?: number;
  rating?: number;
  soldCount?: number;
  stock?: number;
  variants?: string[];
  likesCount: number;
  likedBy?: string[];
  commentsCount: number;
  savesCount: number;
  viewsCount: number;
  // 25 free clicks + paid recharge credits
  freeClicksRemaining: number;
  paidClicksRemaining: number;
  clicksUsed: number;
  isBannerActive: boolean;
  isHidden?: boolean;
  isShowcase?: boolean;
  isLocal?: boolean;
  createdAt: number;
}

export interface ReelComment {
  id: string;
  reelId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  text: string;
  createdAt: number;
}

export interface SeoGuide {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  metaDescriptionAr: string;
  metaDescriptionEn: string;
  excerptAr: string;
  excerptEn: string;
  contentAr: string;
  contentEn: string;
  categoryAr: string;
  categoryEn: string;
  coverImage: string;
  authorName: string;
  readTimeMinutes: number;
  viewsCount: number;
  publishedAt: number;
  isShowcase?: boolean;
}

export type WithdrawalMethod = 'MAD_BANK' | 'MAD_CASHPLUS' | 'MAD_WAFACASH' | 'USDT_TRC20' | 'USDT_BEP20';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amountUsd: number;
  amountMad: number;
  method: WithdrawalMethod;
  accountDetails: string;
  proofImageUrl?: string;
  adminProofImageUrl?: string;
  adminNote?: string;
  status: WithdrawalStatus;
  createdAt: number;
  updatedAt?: number;
}

export interface ReportItem {
  id: string;
  reelId: string;
  reelTitle: string;
  reelAuthorName: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: number;
}

export interface ChatThread {
  userId: string;
  userName: string;
  userEmail: string;
  userAvatar: string;
  lastMessage: string;
  lastMessageAt: number;
  unreadByAdmin: number;
  unreadByUser: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'user' | 'admin' | 'moderator';
  text: string;
  imageUrl?: string;
  createdAt: number;
}

export interface ModeratorEntry {
  email: string;
  displayName?: string;
  active: boolean;
  addedBy: string;
  createdAt: number;
}

export type LegalDocType = 'privacy' | 'terms' | 'disclaimer';

export interface CountryOption {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
}

export interface CartItem {
  key: string; // reelId + variant
  reelId: string;
  title: string;
  image: string;
  priceUsd: number;
  originalPriceUsd?: number;
  variant?: string;
  quantity: number;
  sellerName: string;
  sellerUsername: string;
  promoCode?: string;
}

export type OrderPaymentMethod = 'COD' | 'CARD' | 'USDT';

export type OrderStatus = 'processing' | 'shipped' | 'delivered';

export interface ShopOrder {
  id: string;
  userId: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  paymentMethod: OrderPaymentMethod;
  items: CartItem[];
  subtotalUsd: number;
  discountUsd: number;
  totalUsd: number;
  promoCodeApplied?: string;
  status: OrderStatus;
  createdAt: number;
}

