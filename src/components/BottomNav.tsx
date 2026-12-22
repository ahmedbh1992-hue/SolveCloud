import { Clapperboard, ShoppingBag, Newspaper, PlusSquare, User, ShieldCheck } from 'lucide-react';
import type { Language, NavTab, UserProfile } from '../types';
import { getTranslations } from '../lib/i18n';

interface BottomNavProps {
  lang: Language;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: UserProfile | null;
  canAccessAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenLegal: (doc: 'privacy' | 'terms' | 'disclaimer') => void;
}

export function BottomNav({
  lang,
  activeTab,
  onSelectTab,
  user,
  canAccessAdmin,
  onOpenAdmin,
  onOpenLegal,
}: BottomNavProps) {
  const t = getTranslations(lang);

  const items: { id: NavTab; label: string; icon: typeof Clapperboard }[] = [
    { id: 'reels', label: t.navReels, icon: Clapperboard },
    { id: 'shop', label: t.navShop, icon: ShoppingBag },
    { id: 'publish', label: t.navPublish, icon: PlusSquare },
    { id: 'seo', label: t.navSeo, icon: Newspaper },
    { id: 'profile', label: t.navProfile, icon: User },
  ];

  return (
    <>
      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0B0F]/95 backdrop-blur-md border-t border-white/10 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const isPublish = item.id === 'publish';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#FF3B5C]' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {isPublish ? (
                  <span className="inline-flex items-center justify-center w-9 h-7 rounded-lg bg-[#FF3B5C] text-white">
                    <Icon className="w-4 h-4" />
                  </span>
                ) : (
                  <Icon className="w-5 h-5" />
                )}
                <span className="text-[11px] font-medium whitespace-nowrap truncate max-w-[84px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop Side Navigation Rail */}
      <aside className="hidden lg:flex fixed top-0 bottom-0 start-0 z-40 w-[220px] flex-col bg-[#0B0B0F] border-e border-white/10 px-4 py-6">
        <button
          type="button"
          onClick={() => onSelectTab('reels')}
          className="text-start mb-8 px-2"
        >
          <span className="text-2xl font-bold tracking-tight text-white whitespace-nowrap">
            Solve<span className="text-[#FF3B5C]">Reels</span>
          </span>
        </button>

        <nav aria-label="Desktop Navigation" className="flex flex-col gap-1.5 flex-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  item.id === 'publish'
                    ? 'bg-[#FF3B5C] hover:bg-[#E62E4D] text-white mt-2'
                    : active
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {canAccessAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium text-[#10B981] hover:bg-[#10B981]/10 transition-colors whitespace-nowrap mt-3"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span className="truncate">{t.adminPanel}</span>
            </button>
          )}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-3">
          {user && (
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/5 transition-colors text-start"
            >
              <img
                src={user.photoURL || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{user.displayName}</p>
                <p className="text-[11px] text-zinc-500 truncate">@{user.username}</p>
              </div>
            </button>
          )}

          <div className="flex flex-wrap gap-x-2.5 gap-y-1 px-2 text-[11px] text-zinc-500">
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-zinc-300 transition-colors"
            >
              {t.legalPrivacy}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hover:text-zinc-300 transition-colors"
            >
              {t.legalTerms}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('disclaimer')}
              className="hover:text-zinc-300 transition-colors"
            >
              {t.legalDisclaimer}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
