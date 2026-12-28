export type Language = 'ar' | 'en';

export type NavTab = 'reels' | 'trends' | 'shop' | 'publish' | 'seo' | 'profile';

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
  role: 'user' | 'moderator' | 'admin' | 'owner';
  isSuperAdmin?: boolean;
  isVerified?: boolean;
  isBanned?: boolean;
  followersCount: number;
  followingCount?: number;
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
  mediaType?: MediaType;
  embedUrl?: string;
  posterUrl?: string;
  thumbnailUrl?: string;
  caption: string;
  country: string; // ISO code or 'GLOBAL'
  city?: string;
  neighborhood?: string;
  category: string;
  productTitle: string;
  productName?: string;
  productImage: string;
  promoCode?: string;
  dealCode?: string;
  productUrl: string;
  sourcePlatform?: string;
  linkType: LinkCategory;
  isVerifiedLink: boolean;
  // TikTok Shop fields (optional so existing Firestore docs remain valid)
  priceUsd?: number;
  priceLabel?: string;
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
  // Click counter (starts at 0) + free banner limit (defaults to 10)
  clicks?: number;
  clicksByCountry?: Record<string, number>;
  clickLimit?: number;
  bannerActive?: boolean;
  freeClicksRemaining: number;
  paidClicksRemaining: number;
  clicksUsed: number;
  priceVotes?: PriceVotes;
  status?: ReelStatus;
  moderationStatus?: 'pending' | 'approved' | 'rejected';
  reviewFlag?: 'needs_review' | 'approved' | '';
  needsReview?: boolean;
  isPaused?: boolean;
  isBannerActive: boolean;
  isHidden?: boolean;
  isShowcase?: boolean;
  isLocal?: boolean;
  createdAt: number;
}

export type PriceVoteOption = 'deal' | 'fair' | 'high';

export interface PriceVotes {
  deal: number;
  fair: number;
  high: number;
}

export type ReelStatus = 'active' | 'paused' | 'pending' | 'rejected';

export type MediaType = 'youtube' | 'shorts' | 'video';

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

export type SeoCoverSource = 'manual' | 'link' | 'none';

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
  coverImageSource?: SeoCoverSource;
  authorId?: string;
  authorName: string;
  title?: string;
  body?: string;
  linkUrl?: string;
  country?: string;
  city?: string;
  area?: string;
  readTimeMinutes: number;
  viewsCount: number;
  publishedAt: number;
  createdAt?: number;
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

export type EscrowStatus = 'open' | 'in_review' | 'completed' | 'disputed';

export type EscrowSenderRole = 'buyer' | 'seller' | 'admin' | 'moderator';

export interface EscrowChat {
  id: string;
  type?: 'escrow' | 'banner_activation';
  reelId: string;
  reelTitle: string;
  priceText: string;
  offerUrl: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  status: EscrowStatus;
  lastMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface EscrowMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: EscrowSenderRole;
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

export type NotificationType =
  | 'missing_video_link'
  | 'missing_cover'
  | 'review_link'
  | 'update_details'
  | 'custom';

export interface UserNotification {
  id: string;
  recipientUid: string;
  recipientHandle: string;
  reelId: string;
  type: NotificationType | string;
  title: string;
  message: string;
  read: boolean;
  createdAt: number;
  actionUrl: string;
  // Optional display metadata (and legacy read compatibility)
  dealCode?: string;
  reelTitle?: string;
  sentById?: string;
  sentByName?: string;
  isLocal?: boolean;
}

export type LegalDocType = 'privacy' | 'terms' | 'disclaimer' | 'earning_terms';

export interface CountryOption {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
}

export interface LocationFilter {
  country: string; // ISO code or 'GLOBAL'
  city: string; // city id or 'ALL'
  neighborhood: string; // neighborhood id or 'ALL'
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

export interface TrendItem {
  id: string;
  titleAr: string;
  titleEn: string;
  description: string;
  descriptionAr: string;
  descriptionEn: string;
  category: string;
  estimatedPrice?: string;
  imageUrl?: string;
  linkedDealId?: string;
  amazonUrl?: string;
  aliexpressUrl?: string;
  jumiaUrl?: string;
  isActive: boolean;
  isFeatured: boolean;
  order: number;
  views?: number;
  clicks?: number;
  createdAt?: number;
  updatedAt?: number;
  isSeed?: boolean;
  isLocal?: boolean;
}
