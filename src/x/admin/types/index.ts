import { t } from "elysia";
import { Type } from "@sinclair/typebox";
import { MAX_INR } from "../helpers";

export const MAX_INT4 = 2_147_483_647;

/// Raw TypeBox integer avoids Elysia's numeric-string union in OpenAPI,
/// which makes Scalar UI generate invalid `""` samples for integer fields.
export const integer = (options: { minimum?: number; maximum?: number } = {}) =>
  Type.Integer(options);

export const optionalString = (maxLength: number) =>
  t.Optional(t.String({ maxLength }));

export const requiredString = (maxLength: number, minLength = 1) =>
  t.String({ minLength, maxLength });

export const optionalInt = (max = MAX_INT4) =>
  t.Optional(integer({ minimum: 0, maximum: max }));

export const optionalInr = t.Optional(t.Number({ minimum: 0, maximum: MAX_INR }));

export const nullableInr = t.Optional(
  t.Union([t.Number({ minimum: 0, maximum: MAX_INR }), t.Null()])
);

export const optionalBoolean = t.Optional(t.Boolean());
