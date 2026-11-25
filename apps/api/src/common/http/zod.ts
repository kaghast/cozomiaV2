import { ERROR_CODES } from '@cozomia/shared';
import { type PipeTransform } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';
import { AppException } from './app-exception.js';

/**
 * Validates and transforms a request part with a shared Zod schema (packages/validation).
 * Replaces nestjs-zod, which does not support NestJS 12 yet (see DECISIONS.md ADR-006).
 */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new AppException(
      ERROR_CODES.VALIDATION_FAILED,
      'Gönderilen bilgiler geçersiz.',
      422,
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
}

export const zodPipe = <S extends z.ZodType>(schema: S) => new ZodPipe(schema);

function toOpenApiSchema(schema: z.ZodType, io: 'input' | 'output' = 'input') {
  const json = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/** OpenAPI request body generated from the Zod schema. */
export const ApiZodBody = (schema: z.ZodType) =>
  ApiBody({ schema: toOpenApiSchema(schema) as never });

/** OpenAPI query parameters generated from a Zod object schema. */
export function ApiZodQuery(schema: z.ZodObject): MethodDecorator {
  const decorators = Object.entries(schema.shape).map(([name, field]) =>
    ApiQuery({
      name,
      required: !(field as z.ZodType).safeParse(undefined).success,
      schema: toOpenApiSchema(field as z.ZodType) as never,
    }),
  );
  return (target, key, descriptor) => {
    for (const d of decorators) d(target, key, descriptor);
  };
}
