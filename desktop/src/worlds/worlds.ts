/** The rooms, and the seven worlds that can dress them. Rooms never move; only their names change. */
export type RoomId = "home" | "today" | "week" | "month" | "work" | "money" | "health" | "house" | "goals" | "ideas";
export type WorldId = "astra" | "amau" | "heart" | "inq" | "recl" | "game" | "dark";

export const ROOMS: { id: RoomId; about: string; color: string; icon: string }[] = [
  { id: "home", about: "Home base", color: "#ffc9a8", icon: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6" },
  { id: "today", about: "Today, and only today", color: "#ffe08a", icon: "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8" },
  { id: "week", about: "The next seven days", color: "#b9e0f2", icon: "M4 6h16v14H4zM4 10h16M9 10v10M15 10v10" },
  { id: "month", about: "The whole month", color: "#c8d6ff", icon: "M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M8 14h.1M12 14h.1M16 14h.1" },
  { id: "work", about: "Work and Crew Hub", color: "#ffb3a3", icon: "M5 9h14l2 11H3zM8 9V5h8v4M8 14h8" },
  { id: "money", about: "Money and bills", color: "#bfe6c3", icon: "M4 7h16v12H4zM4 11h16M15 15h2" },
  { id: "health", about: "Health and rest", color: "#a8e3dc", icon: "M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0" },
  { id: "house", about: "Home and family", color: "#ffd3b0", icon: "M3 10h18M6 10v10M18 10v10M9 10V6h6v4" },
  { id: "goals", about: "Goals and projects", color: "#e0cdf5", icon: "M12 21V4M12 5h7l2 2.5L19 10h-7M12 12H5l-2 2.5L5 17h7" },
  { id: "ideas", about: "Ideas and journal", color: "#f7c6dd", icon: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" },
];

export interface World {
  name: string;
  about: string;
  helper: string;
  /** Where Venat sits. */
  seat: string;
  /** Room names, in ROOMS order. */
  rooms: string[];
  /** Four words for how a day feels, best first. */
  moods: string[];
  /** The mode this world was drawn for. */
  own: "light" | "dark";
  /** Page, card, text, accent, text on accent, menu, menu text. */
  light: string;
  dark: string;
  /** What flies off a finished task: a shape and its color. */
  spark: [string, string];
  chime: number[];
  /** The helper's portrait, on a 64 by 64 field. */
  face: string;
}

export const WORLDS: Record<WorldId, World> = {
  astra: {
    name: "The Astrarium", about: "Tarot, stars and old magic", helper: "Noctua", seat: "The Empress’s Seat",
    rooms: ["The Rotunda", "Today’s Orbit", "Seven Spheres", "Moon Almanac", "The Observatory", "Pentacles", "Temperance", "Cups", "Wands", "The Spread"],
    moods: ["The Sun", "The Star", "The Moon", "The Tower"],
    own: "dark",
    light: "#f1edfa #fffdff #28213f #6a4fb0 #ffffff #2a2350 #f3eeff",
    dark: "#14122b #201c42 #f3eeff #e3be6a #241a05 #0e0c21 #f3eeff",
    spark: ["M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z", "#f1c863"],
    chime: [659, 988, 1319],
    face: '<path d="M12 24L18 8l10 8h8l10-8 6 16v18a20 18 0 01-40 0z" fill="#7a63b8"/><circle cx="23" cy="30" r="10" fill="#f3eeff"/><circle cx="41" cy="30" r="10" fill="#f3eeff"/><circle cx="23" cy="30" r="5" fill="#1a1236"/><circle cx="41" cy="30" r="5" fill="#1a1236"/><path d="M28 38h8l-4 8z" fill="#e3be6a"/><path d="M22 52l3-5 3 5 4-5 4 5 3-5 3 5" stroke="#e3be6a" stroke-width="2" fill="none"/>',
  },
  amau: {
    name: "Amaurot", about: "Final Fantasy XIV’s sunken city", helper: "Marlow", seat: "The Seat of Azem",
    rooms: ["Grand Concourse", "The Daily Tide", "Seven Bells", "Tide Table", "The Bureau", "The Vault", "The Baths", "The Convocation", "The Lighthouse", "Hall of Rhetoric"],
    moods: ["Buoyant", "Level", "Sinking", "Full fathom five"],
    own: "dark",
    light: "#e3efed #f8fbf7 #0b2a2e #0d6268 #ffffff #062a2f #f3ead2",
    dark: "#04181c #08282d #f3ead2 #dcb869 #1f1603 #020d0f #f3ead2",
    spark: ["M12 2a10 10 0 100 20 10 10 0 000-20zm0 3a7 7 0 110 14 7 7 0 010-14z", "#dcb869"],
    chime: [330, 494, 740],
    face: '<path d="M12 30a20 22 0 0140 0v8H12z" fill="#e08a6a"/><path d="M14 38c-2 10-8 8-8 14M24 38c0 12-6 10-4 18M40 38c0 12 6 10 4 18M50 38c2 10 8 8 8 14" stroke="#e08a6a" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="25" cy="30" r="4" fill="#031316"/><circle cx="40" cy="30" r="7" fill="none" stroke="#dcb869" stroke-width="2.5"/><circle cx="40" cy="30" r="4" fill="#031316"/><path d="M22 12h20V4H22zM16 12h32v3H16z" fill="#031316"/>',
  },
  heart: {
    name: "Take Your Heart", about: "Persona 5’s phantom thieves", helper: "Alias", seat: "The Untouchable",
    rooms: ["The Hideout", "Today’s Target", "The Game Plan", "The Long Con", "The Day Job", "The Take", "Lay Low", "Found Family", "The Big Score", "Calling Card"],
    moods: ["Unstoppable", "Slick", "Rattled", "Benched"],
    own: "dark",
    light: "#ffffff #f4f4f4 #111111 #c8102a #ffffff #a80b20 #ffffff",
    dark: "#0d0d0d #1c1c1c #ffffff #d4122a #ffffff #a80b20 #ffffff",
    spark: ["M2 4l20-3-8 9 8 12L4 18l5-7z", "#e0142c"],
    chime: [440, 554, 880],
    face: '<path d="M4 8l56-4-4 52L8 60z" fill="#0d0d0d"/><path d="M10 26c10-10 16-4 22-1 6-3 12-9 22 1 2 14-10 20-17 14-3-3-3-5-5-5s-2 2-5 5c-7 6-19 0-17-14z" fill="#fff"/><path d="M17 29q6-6 11 1-6 5-11-1zM47 29q-6-6-11 1 6 5 11-1z" fill="#d4122a"/><path d="M24 50q10 5 18-3" stroke="#fff" stroke-width="3" fill="none"/>',
  },
  inq: {
    name: "The Inquisition", about: "Dragon Age’s mountain fortress", helper: "Corvin", seat: "The True Throne",
    rooms: ["The Great Hall", "Today’s Orders", "The Campaign", "The Chronicle", "The War Table", "The Coffers", "The Infirmary", "The Hearth", "The Quest", "The Rookery"],
    moods: ["Victorious", "Holding", "Weary", "Wounded"],
    own: "light",
    light: "#efe4cb #faf3e0 #2c2417 #17654a #ffffff #17382c #f3e7c9",
    dark: "#1a1a14 #28281f #f3e7c9 #d0a24c #241803 #10201a #f3e7c9",
    spark: ["M12 0l8 5v8l-8 11-8-11V5z", "#17654a"],
    chime: [294, 440, 587],
    face: '<path d="M10 30c0-14 10-22 22-22s20 8 20 20c0 20-12 30-24 30-8 0-14-4-18-10l8-4c-6-4-8-8-8-14z" fill="#23262e"/><path d="M50 24l12 8-14 4z" fill="#c79a45"/><circle cx="42" cy="24" r="4" fill="#f3e7c9"/><circle cx="43" cy="24" r="2" fill="#000"/><path d="M22 40h16v14l-8 5-8-5z" fill="#17654a"/>',
  },
  recl: {
    name: "The Reclamation", about: "Horizon’s overgrown old world", helper: "Focus", seat: "The Sun-Queen’s Seat",
    rooms: ["The Campfire", "Today’s Hunt", "Seven Suns", "The Long Count", "The Tallneck", "Metal Shards", "Medicine Pouch", "The Embrace", "The Proving", "Datapoints"],
    moods: ["Thriving", "Stable", "Low power", "Repairing"],
    own: "dark",
    light: "#e9eee2 #f9fbf4 #1f2b21 #a2481c #ffffff #2b3d2e #eef5ea",
    dark: "#131c16 #1e2a21 #e9f3e6 #5fe0e6 #03282b #0c130f #e9f3e6",
    spark: ["M3 21C3 8 10 2 22 2c0 12-7 19-19 19z", "#6c9a4c"],
    chime: [523, 784, 1047],
    face: '<circle cx="32" cy="32" r="30" fill="#14363a"/><path d="M32 4v8M32 52v8M4 32h8M52 32h8" stroke="#6ff0f5" stroke-width="2.500"/><circle cx="32" cy="32" r="23" fill="none" stroke="#6ff0f5" stroke-width="1.500" stroke-dasharray="7 4"/><path d="M20 22q12-8 24 0 4 14-12 26-16-12-12-26z" fill="#e4e9e4" stroke="#a2481c" stroke-width="2"/><circle cx="32" cy="30" r="6" fill="#14363a"/><circle cx="32" cy="30" r="3" fill="#6ff0f5"/>',
  },
  game: {
    name: "Game Day", about: "Broadcast graphics, your colors", helper: "Scout", seat: "The Owner’s Box",
    rooms: ["Home Field", "Game Plan", "This Week’s Slate", "Full Season", "Press Box", "Ticket Office", "Training Room", "Home Team", "Trophy Case", "The Playbook"],
    moods: ["Healthy", "Probable", "Questionable", "Out"],
    own: "light",
    light: "#f3f5f8 #ffffff #10151f var(--c1) var(--o1) var(--c1) var(--o1)",
    dark: "#0c1018 #171d29 #f4f6fb var(--c2) var(--o2) #060910 #ffffff",
    spark: ["M0 6h20l4 12H4z", "var(--c2)"],
    chime: [392, 523, 659],
    face: '<circle cx="32" cy="35" r="19" fill="#b98056"/><path d="M12 33a20 20 0 0140 0" fill="none" style="stroke:var(--c2)" stroke-width="6"/><path d="M14 28a18 18 0 0136 0z" style="fill:var(--c1)"/><rect x="7" y="28" width="10" height="16" rx="4" fill="#dfe4ee"/><rect x="47" y="28" width="10" height="16" rx="4" fill="#dfe4ee"/><path d="M12 43c2 9 8 10 15 9" stroke="#dfe4ee" stroke-width="3" fill="none"/><circle cx="26" cy="36" r="2.6" fill="#222"/><circle cx="38" cy="36" r="2.6" fill="#222"/>',
  },
  dark: {
    name: "Dark Hour", about: "Persona 3’s midnight hour", helper: "Juno", seat: "The Moonlit Seat",
    rooms: ["The Dorm", "Today", "Seven Nights", "Moon Calendar", "Command Room", "Night Shop", "Condition", "Social Links", "The Tower", "Velvet Room"],
    moods: ["Great", "Good", "Tired", "Sick"],
    own: "dark",
    light: "#eaf4f7 #ffffff #08263a #0a6c86 #ffffff #0b3550 #e6f6ff",
    dark: "#071a2b #0d2940 #e6f6ff #52e0ff #04202f #04111d #e6f6ff",
    spark: ["M16 1a11 11 0 107 16A9 9 0 0116 1z", "#c6e88a"],
    chime: [659, 988, 1319],
    face: '<circle cx="32" cy="32" r="30" fill="#17405c"/><circle cx="32" cy="34" r="16" fill="#ffe0cc"/><path d="M14 38C10 14 26 8 34 9c14 1 20 14 16 30-2-8-6-13-10-15-8 5-18 3-22 4-2 3-3 6-4 10z" fill="#c9455c"/><path d="M18 34h28v7H18z" fill="#52e0ff" opacity=".85"/><path d="M27 46c3 2 7 2 10 0" stroke="#7a3340" stroke-width="2" fill="none"/>',
  },
};

export const WORLD_IDS = Object.keys(WORLDS) as WorldId[];
export const roomName = (world: WorldId, id: RoomId) => WORLDS[world].rooms[ROOMS.findIndex((r) => r.id === id)];
