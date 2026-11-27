'use client';
import {useEffect, useRef} from 'react';
import {wordCount, type Book, type Library} from './model';
import {finishedChapters, rememberLastUsed, saveProgress} from './retention';

/**
 * Books' part of "come back" features: remembers the open book for the home page's
 * "Continue writing", keeps the badge counts current, and opens `/books?book=<id>`.
 */
export function useBooksRetention(lib: Library | null, home: boolean, ready: boolean, libraryWords: number, openBook: (b: Book) => void) {
  const opened = useRef(false);
  // /books?book=<id> (from "Continue writing") opens that book once the library is loaded.
  useEffect(() => {
    if (!ready || !lib || opened.current) return;
    opened.current = true;
    const id = new URLSearchParams(window.location.search).get('book');
    if (!id) return;
    const url = new URL(window.location.href); url.searchParams.delete('book');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    const book = lib.books.find(b => b.id === id);
    if (book && (home || lib.activeBook !== id)) openBook(book);
  }, [ready, lib, home, openBook]);
  const active = !home && lib ? lib.books.find(b => b.id === lib.activeBook) : undefined;
  const activeId = active?.id, activeTitle = active?.title;
  useEffect(() => {
    if (ready && activeId) rememberLastUsed('books', `/books?book=${encodeURIComponent(activeId)}`, activeTitle || 'Untitled book');
  }, [ready, activeId, activeTitle]);
  // Badge counts. Only recomputed when the word total or the number of books changes.
  const books = lib?.books.length ?? 0;
  useEffect(() => {
    if (!ready || !lib) return;
    const t = setTimeout(() => {
      const chapters = lib.books.reduce((n, b) => n + finishedChapters(b.chapters.filter(c => !c.folder).map(c => c.scenes.reduce((k, s) => k + wordCount(s.content), 0))), 0);
      saveProgress({books, words: libraryWords, chaptersFinished: chapters});
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, books, libraryWords]);
}
