import { Clapperboard, TrendingUp, Newspaper, PlusSquare, User, ShieldCheck, Settings } from 'lucide-react';
import type { Language, NavTab, UserProfile } from '../types';
import { getTranslations } from '../lib/i18n';
import { UserAvatar } from './UserAvatar';

interface BottomNavProps {
  lang: Language;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: UserProfile | null;
  canAccessAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenSettings: () => void;
  onOpenLegal: (doc: 'privacy' | 'terms' | 'disclaimer') => void;
}

export function BottomNav({
  lang,
  activeTab,
  onSelectTab,
  user,
  canAccessAdmin,
  onOpenAdmin,
  onOpenSettings,
  onOpenLegal,
}: BottomNavProps) {
  const t = getTranslations(lang);

  const items: { id: NavTab; label: string; icon: typeof Clapperboard }[] = [
    { id: 'reels', label: t.navReels, icon: Clapperboard },
    { id: 'trends', label: t.navTrends, icon: TrendingUp },
    { id: 'publish', label: t.navPublish, icon: PlusSquare },
    { id: 'seo', label: t.navSeo, icon: Newspaper },
    { id: 'profile', label: t.navProfile, icon: User },
  ];

  return (
    <>
      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#09090b]/80 backdrop-blur-md border-t border-white/10 pb-safe"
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
                  active ? 'text-rose-400' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {isPublish ? (
                  <span className="inline-flex items-center justify-center w-9 h-7 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20">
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
      <aside className="hidden lg:flex fixed top-0 bottom-0 start-0 z-40 w-[220px] flex-col bg-[#09090b]/90 backdrop-blur-md border-e border-white/10 px-4 py-6">
        <button
          type="button"
          onClick={() => onSelectTab('reels')}
          className="text-start mb-8 px-2"
        >
          <span className="text-2xl font-bold tracking-tight text-white whitespace-nowrap">
            {lang === 'ar' ? (
              <>
                همزات <span className="text-rose-500">وصفقات</span>
              </>
            ) : (
              <>
                Hot<span className="text-rose-500">Deals</span>
              </>
            )}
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
                className={`w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                  item.id === 'publish'
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white shadow-lg shadow-rose-500/20 mt-2'
                    : active
                    ? 'bg-white/[0.08] text-white border border-white/10'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 border border-transparent'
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
              className="w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium text-emerald-400 hover:bg-emerald-500/10 border border-transparent hover:border-emerald-500/20 transition-colors whitespace-nowrap mt-3"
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
              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] border border-transparent hover:border-white/10 transition-colors text-start"
            >
              <UserAvatar
                src={user.photoURL}
                name={user.displayName}
                username={user.username}
                className="w-8 h-8"
                textClassName="text-xs"
                iconClassName="w-3.5 h-3.5"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{user.displayName}</p>
                <p className="text-[11px] text-zinc-500 truncate">@{user.username}</p>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="truncate">{lang === 'ar' ? 'الإعدادات' : 'Settings'}</span>
            <span className="ms-auto px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-mono text-zinc-300 uppercase">
              {lang}
            </span>
          </button>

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
