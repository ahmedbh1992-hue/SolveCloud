import React, { useMemo, useState } from 'react';
import {
  X,
  ShoppingBag,
  Trash2,
  Minus,
  Plus,
  Package,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { addDoc, collection } from 'firebase/firestore';
import type {
  CartItem,
  Language,
  OrderPaymentMethod,
  ShopOrder,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType, USD_TO_MAD_RATE } from '../lib/firebase';
import { getTranslations } from '../lib/i18n';

interface CartDrawerProps {
  open: boolean;
  lang: Language;
  user: UserProfile | null;
  items: CartItem[];
  orders: ShopOrder[];
  validPromoCodes: string[];
  onClose: () => void;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onOrderPlaced: (order: ShopOrder) => void;
  onBrowseShop: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type CartView = 'cart' | 'checkout' | 'orders';

export function CartDrawer({
  open,
  lang,
  user,
  items,
  orders,
  validPromoCodes,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onOrderPlaced,
  onBrowseShop,
  onToast,
}: CartDrawerProps) {
  const t = getTranslations(lang);
  const [view, setView] = useState<CartView>('cart');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string>('');

  // Checkout fields
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('COD');
  const [submitting, setSubmitting] = useState(false);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0),
    [items]
  );

  const discount = useMemo(() => {
    if (!appliedPromo) return 0;
    const match = appliedPromo.match(/\d+/);
    const pct = match ? Math.min(40, Math.max(10, Number(match[0]))) : 15;
    return Number(((subtotal * pct) / 100).toFixed(2));
  }, [appliedPromo, subtotal]);

  const total = Math.max(0, Number((subtotal - discount).toFixed(2)));

  if (!open) return null;

  const handleApplyPromo = () => {
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;
    const known = new Set(validPromoCodes.map((c) => c.toUpperCase()));
    if (known.has(clean) || ['SOLVE20', 'GLOW30', 'RUN15', 'BREW10'].includes(clean)) {
      setAppliedPromo(clean);
      onToast(`${t.promoApplied}: ${clean}`);
    } else {
      onToast(t.invalidPromo, 'error');
    }
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    if (!fullName.trim() || !phone.trim() || !city.trim() || !address.trim()) {
      onToast(
        lang === 'ar' ? 'يرجى إكمال بيانات التوصيل.' : 'Please complete your delivery details.',
        'error'
      );
      return;
    }

    setSubmitting(true);
    const orderPayload: Omit<ShopOrder, 'id'> = {
      userId: user?.uid || 'guest',
      customerName: fullName.trim().slice(0, 80),
      phone: phone.trim().slice(0, 30),
      city: city.trim().slice(0, 60),
      address: address.trim().slice(0, 240),
      paymentMethod,
      items: items.map((it) => ({
        ...it,
        quantity: Math.max(1, Math.min(99, Math.floor(it.quantity))),
      })),
      subtotalUsd: Number(subtotal.toFixed(2)),
      discountUsd: discount,
      totalUsd: total,
      ...(appliedPromo ? { promoCodeApplied: appliedPromo } : {}),
      status: 'processing',
      createdAt: Date.now(),
    };

    try {
      const ref = await addDoc(collection(db, 'orders'), orderPayload);
      onOrderPlaced({ id: ref.id, ...orderPayload });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'orders');
      // Still save locally so the shopper gets immediate confirmation even on restricted rules
      onOrderPlaced({ id: `local-${Date.now()}`, ...orderPayload });
    } finally {
      setSubmitting(false);
      setAppliedPromo('');
      setPromoInput('');
      setPhone('');
      setAddress('');
      setView('orders');
      onToast(t.orderSuccess);
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:justify-end animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[86vh] sm:h-full bg-[#14141B] border-t sm:border-t-0 sm:border-s border-white/10 rounded-t-3xl sm:rounded-none flex flex-col animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 pt-safe">
          <div className="flex items-center gap-2">
            {view === 'checkout' && (
              <button
                type="button"
                onClick={() => setView('cart')}
                className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"
              >
                <BackIcon className="w-4 h-4" />
              </button>
            )}
            <ShoppingBag className="w-4 h-4 text-[#FF3B5C]" />
            <h2 className="text-base font-semibold text-white">
              {view === 'checkout'
                ? t.checkoutTitle
                : view === 'orders'
                ? t.myOrders
                : t.cartTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {view !== 'orders' && (
              <button
                type="button"
                onClick={() => setView('orders')}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-200 inline-flex items-center gap-1"
              >
                <Package className="w-3.5 h-3.5" />
                <span>{t.myOrders}</span>
              </button>
            )}
            {view === 'orders' && (
              <button
                type="button"
                onClick={() => setView('cart')}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-200"
              >
                {t.cartTitle}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-white/10 text-zinc-300"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {view === 'cart' && (
            <>
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <ShoppingBag className="w-10 h-10 text-zinc-600 mx-auto" />
                  <p className="text-sm text-zinc-400">{t.cartEmpty}</p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBrowseShop();
                    }}
                    className="min-h-[42px] px-5 rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-sm font-semibold"
                  >
                    {t.browseShop}
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {items.map((item) => (
                      <div
                        key={item.key}
                        className="flex gap-3 p-2.5 rounded-2xl bg-[#0B0B0F] border border-white/10"
                      >
                        <img
                          src={item.image}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#1C1C26]"
                        />
                        <div className="min-w-0 flex-1 flex flex-col justify-between">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-xs font-semibold text-white truncate">
                                {item.title}
                              </h3>
                              {item.variant && (
                                <p className="text-[11px] text-zinc-400">{item.variant}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.key)}
                              aria-label={t.deleteReel}
                              className="text-zinc-500 hover:text-[#FF3B5C] p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-sm font-bold text-white font-mono tabular-nums">
                              ${(item.priceUsd * item.quantity).toFixed(2)}
                            </span>
                            <div className="inline-flex items-center gap-2 bg-[#14141B] border border-white/10 rounded-lg px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => onUpdateQuantity(item.key, -1)}
                                className="w-6 h-6 flex items-center justify-center text-zinc-200 hover:text-white"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="text-xs font-mono font-semibold text-white tabular-nums w-4 text-center">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQuantity(item.key, 1)}
                                className="w-6 h-6 flex items-center justify-center text-zinc-200 hover:text-white"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Promo Code */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder={t.promoCodeLabel}
                      className="flex-1 min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF3B5C]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                    >
                      {t.applyPromo}
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {view === 'checkout' && (
            <form id="solvereels-checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">{t.fullName} *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.phone} *</label>
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+212 6..."
                    className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.city} *</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">{t.address} *</label>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white resize-none focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-zinc-400">{t.paymentMethod}</label>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { id: 'COD' as OrderPaymentMethod, label: t.payCod },
                    { id: 'CARD' as OrderPaymentMethod, label: t.payCard },
                    { id: 'USDT' as OrderPaymentMethod, label: t.payUsdt },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`min-h-[42px] px-3.5 rounded-xl border text-sm text-start flex items-center justify-between transition-colors ${
                        paymentMethod === opt.id
                          ? 'bg-[#FF3B5C]/15 border-[#FF3B5C] text-white font-medium'
                          : 'bg-[#0B0B0F] border-white/10 text-zinc-300'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {paymentMethod === opt.id && (
                        <CheckCircle2 className="w-4 h-4 text-[#FF3B5C]" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {view === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-14">{t.noOrders}</p>
              ) : (
                orders.map((order) => (
                  <div
                    key={order.id}
                    className="p-3.5 rounded-2xl bg-[#0B0B0F] border border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-zinc-400">#{order.id.slice(-6)}</span>
                      <span className="text-[#10B981] font-medium">
                        {order.status === 'delivered'
                          ? t.orderStatusDelivered
                          : order.status === 'shipped'
                          ? t.orderStatusShipped
                          : t.orderStatusProcessing}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {order.items.map((it) => (
                        <p key={it.key} className="text-xs text-zinc-200 truncate">
                          {it.quantity}× {it.title}
                          {it.variant ? ` (${it.variant})` : ''}
                        </p>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs">
                      <span className="text-zinc-400">
                        {order.city} · {order.paymentMethod}
                      </span>
                      <span className="font-bold text-white font-mono tabular-nums">
                        ${order.totalUsd.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer Totals & Action */}
        {view !== 'orders' && items.length > 0 && (
          <div className="p-4 border-t border-white/10 bg-[#0B0B0F] space-y-3 pb-safe">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>{t.subtotal}</span>
                <span className="font-mono tabular-nums">${subtotal.toFixed(2)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-[#10B981]">
                  <span>
                    {t.discount} ({appliedPromo})
                  </span>
                  <span className="font-mono tabular-nums">-${discount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-400">
                <span>{t.shipping}</span>
                <span className="text-[#10B981]">{t.freeShipping}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-white pt-1.5 border-t border-white/10">
                <span>{t.total}</span>
                <span className="font-mono tabular-nums">
                  ${total.toFixed(2)} · {(total * USD_TO_MAD_RATE).toFixed(0)} MAD
                </span>
              </div>
            </div>

            {view === 'cart' ? (
              <button
                type="button"
                onClick={() => {
                  setFullName((prev) => prev || user?.displayName || '');
                  setView('checkout');
                }}
                className="w-full min-h-[46px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-sm font-semibold transition-colors"
              >
                {t.checkoutTitle}
              </button>
            ) : (
              <button
                type="submit"
                form="solvereels-checkout-form"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? t.loading : t.placeOrder}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
