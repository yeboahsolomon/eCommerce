import { describe, it, expect } from 'vitest';
import { createProductSchema, updateCategorySchema, updateProductSchema } from '../utils/validators.js';

describe('Update schemas', () => {
  it('never add fields that were not sent', () => {
    // Hiding a product used to reset its stock to 0.
    expect(updateProductSchema.parse({ isActive: false })).toEqual({ isActive: false });
    expect(updateCategorySchema.parse({ name: 'Phones' })).toEqual({ name: 'Phones' });
  });

  it('still check the fields that are sent', () => {
    expect(updateProductSchema.safeParse({ stockQuantity: -1 }).success).toBe(false);
    expect(updateProductSchema.parse({ stockQuantity: 7 })).toEqual({ stockQuantity: 7 });
  });

  it('keep the defaults for new products', () => {
    expect(createProductSchema.shape.stockQuantity.parse(undefined)).toBe(0);
  });
});
