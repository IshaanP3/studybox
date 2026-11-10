import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { dishKey } from '@/lib/dining';
import { loadFavoriteDishes, saveFavoriteDishes } from '@/lib/storage';

type FavoritesContextValue = {
  /** Starred dish names, or null while loading. */
  favorites: string[] | null;
  isFavorite: (name: string) => boolean;
  /** Stars a dish, or unstars it if it's already starred. */
  toggle: (name: string) => Promise<void>;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

/** Dishes starred on the dining menus, saved on the phone. */
export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<string[] | null>(null);
  const latest = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadFavoriteDishes().then(
      (loaded) => {
        if (!cancelled) {
          latest.current = loaded;
          setFavorites(loaded);
        }
      },
      () => !cancelled && setFavorites([]),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const keys = new Set((favorites ?? []).map(dishKey));
  const toggle = async (name: string) => {
    const key = dishKey(name);
    const next = latest.current.some((favorite) => dishKey(favorite) === key)
      ? latest.current.filter((favorite) => dishKey(favorite) !== key)
      : [...latest.current, name.trim()];
    latest.current = next;
    setFavorites(next);
    await saveFavoriteDishes(next);
  };

  return (
    <FavoritesContext.Provider
      value={{ favorites, isFavorite: (name) => keys.has(dishKey(name)), toggle }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const value = useContext(FavoritesContext);
  if (value === null) {
    throw new Error('useFavorites must be used inside FavoritesProvider.');
  }
  return value;
}
