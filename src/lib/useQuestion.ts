import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Loads the text of the current question card (cards.id = room.question_id). */
export function useQuestion(questionId: string | null | undefined): string | null {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setText(null);
    if (!questionId) return;
    (async () => {
      try {
        const { data } = await supabase
          .from('cards')
          .select('text')
          .eq('id', questionId)
          .maybeSingle();
        if (!cancelled) setText((data as { text: string } | null)?.text ?? null);
      } catch {
        if (!cancelled) setText(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  return text;
}
