'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { type FieldValues, type Path, useForm, type UseFormProps } from 'react-hook-form';
import { type z } from 'zod';
import { ApiError, errorMessage } from '@/lib/api/errors';

/**
 * react-hook-form wired to a shared Zod schema (same schema the API validates with) plus
 * mapping of API problem+json field errors back onto the form.
 */
export function useApiForm<S extends z.ZodType<FieldValues, FieldValues>>(
  schema: S,
  options: Omit<UseFormProps<z.input<S>, unknown, z.output<S>>, 'resolver'> = {},
) {
  // Errors appear when a field is left (then update while typing), not only on submit.
  const form = useForm<z.input<S>, unknown, z.output<S>>({ mode: 'onTouched', ...options, resolver: zodResolver(schema as never) as never });
  const [formError, setFormError] = useState<string | null>(null);

  const handle = (fn: (values: z.output<S>) => Promise<void>) =>
    form.handleSubmit(async (values) => {
      setFormError(null);
      try {
        await fn(values);
      } catch (err) {
        if (err instanceof ApiError && err.problem.errors?.length) {
          for (const [path, message] of Object.entries(err.fieldErrors)) {
            form.setError(path as Path<z.input<S>>, { message });
          }
        }
        setFormError(errorMessage(err));
      }
    });

  return { form, formError, setFormError, handle };
}
