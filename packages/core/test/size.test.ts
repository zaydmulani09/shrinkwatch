import { describe, expect, it } from 'vitest';
import { comparable, parseNumber, parseSize, stripSize, unitPriceLabel } from '../src/size.ts';

const OZ = 28.3495;
const FLOZ = 29.5735;

describe('parseSize', () => {
  const cases: [string, number, string, string][] = [
    ['Doritos Nacho Cheese Party Size, 9.25 oz', 9.25 * OZ, 'g', '9.25 oz'],
    ['Folgers Classic Roast 43.5 OZ canister', 43.5 * OZ, 'g', '43.5 oz'],
    ['Gatorade Thirst Quencher, 28 fl oz bottle', 28 * FLOZ, 'ml', '28 fl oz'],
    ['Gatorade 28 Fl. Oz.', 28 * FLOZ, 'ml', '28 fl oz'],
    ['Juice 52 fluid ounces', 52 * FLOZ, 'ml', '52 fl oz'],
    ['Ground beef 1 lb', 453.592, 'g', '1 lb'],
    ['Russet potatoes, 5 lbs', 5 * 453.592, 'g', '5 lbs'],
    ['Basmati rice 2 kg', 2000, 'g', '2 kg'],
    ['Pasta 500g', 500, 'g', '500g'],
    ['Pasta 454 grams', 454, 'g', '454 grams'],
    ['Sparkling water 500 mL', 500, 'ml', '500 ml'],
    ['Olive oil 1.5 L', 1500, 'ml', '1.5 l'],
    ['Olive oil 1 liter', 1000, 'ml', '1 liter'],
    ['Whole milk, 1 gal', 3785.41, 'ml', '1 gal'],
    ['Whole milk 1/2 gal', 3785.41 / 2, 'ml', '1/2 gal'],
    ['Tillamook ice cream 1.5 qt', 1.5 * 946.353, 'ml', '1.5 qt'],
    ['Ice cream 1 pint', 473.176, 'ml', '1 pint'],
    ['Cheddar 1 1/2 lb block', 1.5 * 453.592, 'g', '1 1/2 lb'],
    ['Butter ½ lb', 0.5 * 453.592, 'g', '1/2 lb'],
    ['Pecans 1½ lb', 1.5 * 453.592, 'g', '1 1/2 lb'],
    ['Eggs, 12 ct', 12, 'ct', '12 ct'],
    ['Eggs 1 dozen', 12, 'ct', '1 dozen'],
    ['Tide Pods 42 count', 42, 'ct', '42 count'],
    ['Tide PODS, 39 pods', 39, 'ct', '39 pods'],
    ['Coca-Cola 6 x 12 fl oz', 72 * FLOZ, 'ml', '6 x 12 fl oz'],
    ['Coca-Cola 12x12 fl oz cans', 144 * FLOZ, 'ml', '12 x 12 fl oz'],
    ['La Croix 12 fl oz, 8 pack', 96 * FLOZ, 'ml', '8 x 12 fl oz'],
    ['Gatorade 20 fl oz, 8 pk', 160 * FLOZ, 'ml', '8 x 20 fl oz'],
    ['Granola bars 1.49 oz each, 12 ct', 12 * 1.49 * OZ, 'g', '12 x 1.49 oz'],
    ['Yogurt 5.3 oz, Pack of 4', 4 * 5.3 * OZ, 'g', '4 x 5.3 oz'],
    ['Paper towels 2 pk', 2, 'pack', '2 pk'],
    ['Batteries, Pack of 8', 8, 'pack', 'pack of 8'],
    ['Charmin Ultra Soft, 12 Mega Rolls, 264 Sheets Per Roll', 12 * 264, 'sheets', '12 rolls x 264 sheets'],
    ['Charmin Ultra Soft 6 Double Rolls', 6, 'rolls', '6 rolls'],
    ['Paper towel, 1,000 sheets', 1000, 'sheets', '1000 sheets'],
    ['Kleenex Ultra Soft, 3 Boxes, 60 Tissues per Box', 180, 'ct', '3 x 60 tissues'],
    ['K-Cup Pods 24 ct, 4 pack', 96, 'ct', '4 x 24 ct'],
    ['Peanut butter 16.3-oz jar', 16.3 * OZ, 'g', '16.3 oz'],
  ];
  for (const [text, value, unit, label] of cases) {
    it(text, () => {
      const s = parseSize(text)!;
      expect(s).not.toBeNull();
      expect(s.value).toBeCloseTo(value, 3);
      expect(s.unit).toBe(unit);
      expect(s.label).toBe(label);
    });
  }

  it('returns null for text without a size', () => {
    expect(parseSize('Organic bananas')).toBeNull();
    expect(parseSize('2% reduced fat milk')).toBeNull();
    expect(parseSize('')).toBeNull();
    expect(parseSize(undefined)).toBeNull();
  });

  it('does not read prices or model numbers as sizes', () => {
    expect(parseSize('Snack $3.49 each')).toBeNull();
    expect(parseSize('Grain bread 12 grain')).toBeNull();
    expect(parseSize('Doritos 3 layer dip')).toBeNull();
  });

  it('tags dimensions', () => {
    expect(parseSize('9 oz')!.dimension).toBe('mass');
    expect(parseSize('9 fl oz')!.dimension).toBe('volume');
    expect(parseSize('9 ct')!.dimension).toBe('count');
  });
});

describe('helpers', () => {
  it('parses fractions', () => {
    expect(parseNumber('3/4')).toBe(0.75);
    expect(parseNumber('2 1/4')).toBe(2.25);
    expect(parseNumber('.5')).toBe(0.5);
  });

  it('strips sizes from names', () => {
    expect(stripSize('Doritos Nacho Cheese, 9.75 oz')).toBe('doritos nacho cheese,');
    expect(stripSize('Coca-Cola 12 x 12 fl oz cans')).toBe('coca-cola cans');
    expect(stripSize('Kleenex, 3 boxes, 60 tissues per box')).toBe('kleenex, ,');
    expect(stripSize('Yogurt, Pack of 4')).toBe('yogurt,');
  });

  it('only compares like with like', () => {
    expect(comparable(parseSize('9 oz')!, parseSize('250 g')!)).toBe(true);
    expect(comparable(parseSize('9 oz')!, parseSize('9 fl oz')!)).toBe(false);
    expect(comparable(parseSize('12 rolls')!, parseSize('12 ct')!)).toBe(false);
  });

  it('labels unit prices in shopper units', () => {
    const s = parseSize('10 oz')!;
    expect(unitPriceLabel(5 / s.value, s)).toBe('$0.500/oz');
    expect(unitPriceLabel(0.25, parseSize('12 ct')!)).toBe('$0.250/ea');
    expect(unitPriceLabel(0.01, parseSize('240 sheets')!)).toBe('$0.010/sheet');
    expect(unitPriceLabel(0.0054, parseSize('240 sheets')!)).toBe('$0.0054/sheet');
  });
});
