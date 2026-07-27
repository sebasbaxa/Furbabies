/**
 * Static seed content: services, staff, plans, kennels and the customer roster.
 *
 * Ported from the web app's fixture generator so the API serves the same shop
 * the mock layer did — the same dogs, the same groomers, and crucially the same
 * deliberately non-compliant vaccination records, which are what make the
 * vaccination gate demonstrable rather than theoretical.
 */

import type { GroomerSkill, SizeGroup } from "@furbabies/shared";

export interface DogSeed {
  name: string;
  breed: string;
  sizeGroup: SizeGroup;
  weightLb: number;
  ageMonths: number;
  sex: "MALE" | "FEMALE";
  temperament?: string;
}

export interface CustomerSeed {
  name: string;
  email: string;
  phone: string;
  dogs: DogSeed[];
}

export const CUSTOMER_SEEDS: CustomerSeed[] = [
  {
    name: "Sarah Whitfield",
    email: "sarah.whitfield@example.com",
    phone: "(503) 555-0142",
    dogs: [
      {
        name: "Biscuit",
        breed: "Golden Retriever",
        sizeGroup: "LARGE",
        weightLb: 68,
        ageMonths: 41,
        sex: "MALE",
        temperament:
          "Everybody's friend. Will body-slam smaller dogs out of pure enthusiasm — redirect rather than scold.",
      },
    ],
  },
  {
    name: "Marcus Chen",
    email: "marcus.chen@example.com",
    phone: "(503) 555-0187",
    dogs: [
      {
        name: "Nori",
        breed: "Shiba Inu",
        sizeGroup: "MEDIUM",
        weightLb: 23,
        ageMonths: 55,
        sex: "FEMALE",
        temperament: "Aloof but tolerant. Screams during nail trims — it is theatre, not pain.",
      },
      {
        name: "Yuzu",
        breed: "Shiba Inu",
        sizeGroup: "MEDIUM",
        weightLb: 21,
        ageMonths: 30,
        sex: "MALE",
        temperament: "Escape artist. Double-check the gate latch behind him.",
      },
    ],
  },
  {
    name: "Elena Rodriguez",
    email: "elena.rodriguez@example.com",
    phone: "(503) 555-0119",
    dogs: [
      {
        name: "Pepper",
        breed: "Miniature Schnauzer",
        sizeGroup: "SMALL",
        weightLb: 16,
        ageMonths: 74,
        sex: "FEMALE",
        temperament: "Vocal at drop-off, settles within five minutes.",
      },
    ],
  },
  {
    name: "Jamal Carter",
    email: "jamal.carter@example.com",
    phone: "(503) 555-0163",
    dogs: [
      {
        name: "Tank",
        breed: "English Bulldog",
        sizeGroup: "MEDIUM",
        weightLb: 44,
        ageMonths: 62,
        sex: "MALE",
        temperament: "Overheats fast. Indoor play only above 78°F, and watch his breathing.",
      },
    ],
  },
  {
    name: "Aisha Bello",
    email: "aisha.bello@example.com",
    phone: "(503) 555-0198",
    dogs: [
      {
        name: "Zuri",
        breed: "Standard Poodle",
        sizeGroup: "LARGE",
        weightLb: 52,
        ageMonths: 38,
        sex: "FEMALE",
        temperament:
          "Sharp and sensitive. Learns routines instantly and gets anxious when they change.",
      },
      {
        name: "Kofi",
        breed: "Standard Poodle",
        sizeGroup: "LARGE",
        weightLb: 58,
        ageMonths: 26,
        sex: "MALE",
      },
    ],
  },
  {
    name: "Tom Bradley",
    email: "tom.bradley@example.com",
    phone: "(503) 555-0155",
    dogs: [
      {
        name: "Waffles",
        breed: "Labradoodle",
        sizeGroup: "LARGE",
        weightLb: 61,
        ageMonths: 19,
        sex: "MALE",
        temperament: "Mats badly behind the ears if he skips a groom.",
      },
    ],
  },
  {
    name: "Grace Kim",
    email: "grace.kim@example.com",
    phone: "(503) 555-0171",
    dogs: [
      {
        name: "Mochi",
        breed: "Pomeranian",
        sizeGroup: "SMALL",
        weightLb: 8,
        ageMonths: 47,
        sex: "FEMALE",
        temperament:
          "Prefers the small yard. Do not let her convince you she can hang with the big dogs.",
      },
    ],
  },
  {
    name: "Diego Santos",
    email: "diego.santos@example.com",
    phone: "(503) 555-0134",
    dogs: [
      {
        name: "Luna",
        breed: "Border Collie",
        sizeGroup: "MEDIUM",
        weightLb: 38,
        ageMonths: 33,
        sex: "FEMALE",
        temperament: "Needs a job. Herds other dogs if left unstructured — puzzle feeder helps.",
      },
      {
        name: "Sol",
        breed: "Border Collie",
        sizeGroup: "MEDIUM",
        weightLb: 41,
        ageMonths: 33,
        sex: "MALE",
      },
    ],
  },
  {
    name: "Hannah Fitzgerald",
    email: "hannah.fitzgerald@example.com",
    phone: "(503) 555-0126",
    dogs: [
      {
        name: "Bear",
        breed: "Newfoundland",
        sizeGroup: "GIANT",
        weightLb: 138,
        ageMonths: 51,
        sex: "MALE",
        temperament: "Gentle giant. Drools prodigiously — towel by the door.",
      },
    ],
  },
  {
    name: "Omar Haddad",
    email: "omar.haddad@example.com",
    phone: "(503) 555-0148",
    dogs: [
      {
        name: "Dune",
        breed: "Saluki",
        sizeGroup: "LARGE",
        weightLb: 49,
        ageMonths: 29,
        sex: "MALE",
        temperament: "Bolts if a gate is open. Thin skin — clipper burn risk, go gently.",
      },
    ],
  },
  {
    name: "Beth Nakamura",
    email: "beth.nakamura@example.com",
    phone: "(503) 555-0192",
    dogs: [
      {
        name: "Poppy",
        breed: "Cavalier King Charles Spaniel",
        sizeGroup: "SMALL",
        weightLb: 15,
        ageMonths: 44,
        sex: "FEMALE",
      },
      {
        name: "Fig",
        breed: "Cavalier King Charles Spaniel",
        sizeGroup: "SMALL",
        weightLb: 17,
        ageMonths: 5,
        sex: "MALE",
        temperament: "Puppy — still learning bite inhibition. Short sessions.",
      },
    ],
  },
  {
    name: "Chris Donnelly",
    email: "chris.donnelly@example.com",
    phone: "(503) 555-0117",
    dogs: [
      {
        name: "Rocket",
        breed: "Jack Russell Terrier",
        sizeGroup: "SMALL",
        weightLb: 14,
        ageMonths: 66,
        sex: "MALE",
        temperament: "Relentless. Will play until he drops — enforce rest periods.",
      },
    ],
  },
  {
    name: "Nina Petrova",
    email: "nina.petrova@example.com",
    phone: "(503) 555-0179",
    dogs: [
      {
        name: "Sable",
        breed: "German Shepherd",
        sizeGroup: "LARGE",
        weightLb: 74,
        ageMonths: 57,
        sex: "FEMALE",
        temperament: "Reactive to men in hats at drop-off. Fine once inside.",
      },
    ],
  },
  {
    name: "Wes Okafor",
    email: "wes.okafor@example.com",
    phone: "(503) 555-0104",
    dogs: [
      {
        name: "Mango",
        breed: "Cocker Spaniel",
        sizeGroup: "MEDIUM",
        weightLb: 27,
        ageMonths: 36,
        sex: "FEMALE",
        temperament: "Chronic ear infections — keep ears dry, flag anything that smells off.",
      },
    ],
  },
];

export const STAFF_SEEDS: {
  key: string;
  name: string;
  title: string;
  isGroomer: boolean;
  skills: GroomerSkill[];
  colorIndex: number;
}[] = [
  {
    key: "maya",
    name: "Maya Okonkwo",
    title: "Lead Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "HAND_STRIP", "DOODLE_COAT", "NAILS", "PUPPY"],
    colorIndex: 1,
  },
  {
    key: "ruben",
    name: "Ruben Alvarez",
    title: "Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "NAILS", "PUPPY"],
    colorIndex: 2,
  },
  {
    key: "priya",
    name: "Priya Raman",
    title: "Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "DOODLE_COAT", "NAILS"],
    colorIndex: 3,
  },
  { key: "theo", name: "Theo Nakamura", title: "Daycare Lead", isGroomer: false, skills: [], colorIndex: 4 },
  { key: "dana", name: "Dana Whitfield", title: "Owner", isGroomer: false, skills: [], colorIndex: 5 },
];

/** weekday → [start, end]; 0 = Sunday. */
export const SHIFT_SEEDS: Record<string, [number, string, string][]> = {
  maya: [
    [1, "08:00", "16:00"],
    [2, "08:00", "16:00"],
    [3, "08:00", "16:00"],
    [4, "08:00", "16:00"],
    [5, "08:00", "16:00"],
    [6, "09:00", "15:00"],
  ],
  ruben: [
    [2, "09:00", "17:00"],
    [3, "09:00", "17:00"],
    [4, "09:00", "17:00"],
    [5, "09:00", "17:00"],
    [6, "09:00", "17:00"],
  ],
  priya: [
    [1, "08:30", "16:30"],
    [3, "08:30", "16:30"],
    [4, "08:30", "16:30"],
    [5, "08:30", "16:30"],
  ],
};

/**
 * Runs, sized so a dog can always take a run at least its own size. Deliberately
 * scarce — twelve runs against eighteen dogs is what makes the overlap
 * constraint observable rather than theoretical.
 */
export const KENNEL_SEEDS: { name: string; sizeClass: SizeGroup; notes?: string }[] = [
  { name: "Run 1", sizeClass: "SMALL" },
  { name: "Run 2", sizeClass: "SMALL" },
  { name: "Run 3", sizeClass: "SMALL", notes: "Quietest corner — good for nervous dogs." },
  { name: "Run 4", sizeClass: "MEDIUM" },
  { name: "Run 5", sizeClass: "MEDIUM" },
  { name: "Run 6", sizeClass: "MEDIUM" },
  { name: "Run 7", sizeClass: "LARGE" },
  { name: "Run 8", sizeClass: "LARGE" },
  { name: "Run 9", sizeClass: "LARGE", notes: "Direct yard access." },
  { name: "Suite A", sizeClass: "GIANT", notes: "Raised bed, camera." },
  { name: "Suite B", sizeClass: "GIANT", notes: "Raised bed, camera." },
  { name: "Suite C", sizeClass: "GIANT" },
];

export const FEEDING_OPTIONS = [
  "One cup of kibble at noon, in the blue container.",
  "No lunch — feeds at home before drop-off.",
  "Half cup at noon, soaked in warm water for two minutes.",
  "Brings own food. Portion is pre-measured in the bag.",
  "Two small meals: 11am and 3pm. Slow-feeder bowl please.",
];

export const MEDICATION_OPTIONS = [
  undefined,
  undefined,
  undefined,
  "Apoquel, half tablet with lunch.",
  "Ear drops after any bath — both ears, two drops.",
  "Joint supplement chew at noon.",
];

export const VET_PRACTICES: [string, string][] = [
  ["Alberta Street Veterinary", "(503) 555-0210"],
  ["Riverside Animal Hospital", "(503) 555-0288"],
  ["Cedar Hills Veterinary Clinic", "(503) 555-0233"],
  ["Northwest Pet Care", "(503) 555-0261"],
];

export const MOOD_NOTES = [
  "Settled quickly, played well in the group.",
  "A bit clingy at drop-off, fine after ten minutes.",
  "High energy all day — will sleep well tonight.",
  "Napped through most of the afternoon.",
  "Chose to hang out with staff rather than the group.",
];

export const GROOM_NOTES = [
  "Owner asked for a shorter cut than last time.",
  "Leave the tail feathering long.",
  "Sensitive around the back feet.",
  "Puppy cut, tidy the face.",
];

export const EMERGENCY_NAMES = [
  "Alex Moreau",
  "Jordan Blake",
  "Sam Ellery",
  "Riley Duncan",
  "Casey Vaughn",
];

export const RELATIONSHIPS = ["Partner", "Neighbour", "Sibling", "Friend", "Parent"];

/** The demo customer the web app logs in as. */
export const DEMO_CUSTOMER_EMAIL = "sarah.whitfield@example.com";
