import { useEffect } from 'react';

/** Names the browser tab while a delivered screen is open, and puts the old name back when it closes. */
export function useTabTitle(title: string): void {
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}
