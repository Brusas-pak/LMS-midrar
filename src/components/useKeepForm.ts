'use client';

import { startTransition, useActionState, type FormEvent } from 'react';

/**
 * Like useActionState, but submits through onSubmit so React does not clear the form:
 * after an error the person's typing stays.
 */
export function useKeepForm<S extends { error?: string } | undefined>(
  act: (prev: Awaited<S>, form: FormData) => Promise<S>
) {
  const [state, dispatch, pending] = useActionState(act, undefined as Awaited<S>);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(() => dispatch(data));
  };
  return { state, onSubmit, pending };
}
