/**
 * Granny's notes on a tree's numbers and on its care: the text of the
 * notebook's "A tree's numbers" and "Care" sections, in her voice. Every
 * figure comes from the sim's exports, so a page cannot drift from the rules.
 */

import {
  FERTILIZER_DAYS,
  FERTILIZER_MULT,
  MAX_NATURAL_BRANCHES,
  MAX_TWIGS_PER_BRANCH,
  PREMIUM_SOIL_DRIFT_MULT,
  PREMIUM_SOIL_STRESS_MULT,
  REPOT_COOLDOWN_DAYS,
  REPOT_SEASONS,
  REPOT_VIGOR,
  TWIG_MIN_PARENT_CM,
  VIGOR_DRIFT_PER_DAY,
  VIGOR_FLOOR,
  VITALITY_LOSS_DRY,
  VITALITY_LOSS_WET,
  VITALITY_RECOVERY_PER_DAY,
  WATER_DRY_BELOW,
  WATER_POUR,
  WATER_WET_ABOVE,
} from '../sim/growth';
import { SPECIES } from '../sim/species';
import { WATER_NEEDS_BELOW } from '../sim/tree';
import { PINCH_COOLDOWN_DAYS, PINCH_REMOVES_CM, PRUNE_SEASONS } from '../sim/training';

/** One page of notes: a title and its paragraphs, '' for a blank line; the paragraphs indexed in `headings` are drawn in the heading ink. */
export interface NotesPage {
  readonly title: string;
  readonly paragraphs: readonly string[];
  readonly headings?: readonly number[];
}

const n = (value: number): string => String(value);
/** How much of a loss or drift premium soil takes off, as a percentage. */
const soilCut = (mult: number): string => n(Math.round((1 - mult) * 100));

/** The pages of "A tree's numbers": vitality, water, vigor, growth, then foliage, branches and age. */
export function numbersPages(): NotesPage[] {
  return [
    {
      title: "A tree's numbers: Vitality",
      paragraphs: [
        `Vitality is how well the tree is, out of 100. It climbs ${n(VITALITY_RECOVERY_PER_DAY)} a day while its water sits between ${n(WATER_DRY_BELOW)} and ${n(WATER_WET_ABOVE)}.`,
        '',
        `Let the pot run dry, under ${n(WATER_DRY_BELOW)}, and it loses ${n(VITALITY_LOSS_DRY)} a day. Keep it soaked, over ${n(WATER_WET_ABOVE)}, and it loses ${n(VITALITY_LOSS_WET)} a day.`,
        '',
        `A weak tree grows slowly and scores less, since its score shrinks along with its vitality. Trees never die, but at 0 they stop growing. Premium soil cuts both losses by ${soilCut(PREMIUM_SOIL_STRESS_MULT)}%. Mend the watering and it heals by itself.`,
      ],
    },
    {
      title: "A tree's numbers: Water",
      paragraphs: [
        `Water is how full the pot is. Each pour adds ${n(WATER_POUR)}, and then it drains a little every day: fastest in summer, slowest in winter, and quicker for thirsty species.`,
        '',
        `Water when it gets low, under ${n(WATER_NEEDS_BELOW)}. One pour on a thirsty tree lands it in the good band. Pour again on a tree that is still wet and you tip it over ${n(WATER_WET_ABOVE)}, and soaking costs.`,
      ],
    },
    {
      title: "A tree's numbers: Vigor",
      paragraphs: [
        'Vigor is how lively the roots are, out of 100. Growth follows it: at 50 a tree grows at its usual pace, at 25 at half of it.',
        '',
        `On its own, vigor only goes down: ${n(VIGOR_DRIFT_PER_DAY)} a day as the soil tires, and never under ${n(VIGOR_FLOOR)}. Premium soil slows that by ${soilCut(PREMIUM_SOIL_DRIFT_MULT)}%.`,
        '',
        `Repotting is the cure: it sets vigor back to ${n(REPOT_VIGOR)}. Repot in ${REPOT_SEASONS.join(' and ')} only, ${n(REPOT_COOLDOWN_DAYS)} days apart, with a pot from the shop.`,
      ],
    },
    {
      title: "A tree's numbers: Trunk and growth",
      paragraphs: [
        'Trunk height and thickness creep up a little each day. How much depends on vitality, vigor, the species and the season (see Seasons), and a dormant tree does not grow at all.',
        '',
        `Fertiliser makes growth ${n(FERTILIZER_MULT)}x for ${n(FERTILIZER_DAYS)} days, and one bag is used up each time. You cannot fertilise a dormant tree.`,
        '',
        'Height stops at the species limit, but thickness keeps going. Neither ever goes back down.',
      ],
    },
    {
      title: "A tree's numbers: Foliage, branches, age",
      paragraphs: [
        'Foliage thickens as the tree grows. Clipping a branch shortens it and thins the leaves, and they grow back (a pine clipped in spring thickens instead; see Each species). A crown that is full but not crowded scores best.',
        '',
        `Branches sprout by themselves until there are ${n(MAX_NATURAL_BRANCHES)}; pruning, only in ${PRUNE_SEASONS.join(' and ')}, cuts one off with its twigs. A branch ${n(TWIG_MIN_PARENT_CM)} cm long grows up to ${n(MAX_TWIGS_PER_BRANCH)} twigs, and its leaves move onto them.`,
        '',
        'Age counts the days since the tree began. It only goes up.',
      ],
    },
  ];
}

/** The pages of "Care": what a tree likes, and what to avoid. */
export function carePages(): NotesPage[] {
  return [
    {
      title: 'Care: What a tree likes',
      paragraphs: [
        `Keep the water between ${n(WATER_DRY_BELOW)} and ${n(WATER_WET_ABOVE)}. That is where vitality heals, ${n(VITALITY_RECOVERY_PER_DAY)} a day.`,
        '',
        `Feed it while it is growing: ${n(FERTILIZER_MULT)}x growth for ${n(FERTILIZER_DAYS)} days.`,
        '',
        `Repot in ${REPOT_SEASONS.join(' and ')} when its vigor runs low, into a pot of your choice and premium soil if you have it.`,
        '',
        `Prune in ${PRUNE_SEASONS.join(' and ')}. Clip and wire whenever you like. Pinch a tip to take ${n(PINCH_REMOVES_CM)} cm off without thinning the leaves; while it grows, that can start a twig. Each branch takes one pinch in ${n(PINCH_COOLDOWN_DAYS)} days.`,
      ],
    },
    {
      title: 'Care: Each species',
      paragraphs: [
        'Juniper: the forgiving starter, with no quirk. A good first tree.',
        '',
        `Maple: in summer a dry maple scorches and loses vitality ${n(SPECIES.maple.summerDroughtMultiplier ?? 1)} times as fast, ${n(VITALITY_LOSS_DRY * (SPECIES.maple.summerDroughtMultiplier ?? 1))} a day. Keep its pot watered.`,
        '',
        `Pine: a spring clip on a pine is candling. It thickens the pads by ${n(SPECIES.pine.springClipDensity ?? 0)} instead of thinning them.`,
      ],
    },
    {
      title: 'Care: What to avoid',
      paragraphs: [
        `A dry pot costs ${n(VITALITY_LOSS_DRY)} vitality a day, and a soaked one ${n(VITALITY_LOSS_WET)}. Neglect looks like that: nothing dramatic, just a tree that slows down, scores less and, at 0, stops.`,
        '',
        `Don't fertilise in a dormant season, or repot out of ${REPOT_SEASONS.join(' and ')} or within ${n(REPOT_COOLDOWN_DAYS)} days of the last time. The game will not let you.`,
        '',
        'Aim for vitality near 100, water in the middle, good vigor and a full but airy crown.',
      ],
    },
  ];
}
