// Alien vs Predator, the first Mastery universe (20 Dec 2026, from a fan watch guide Faiz pasted). Data only: the shape is
// described at the top of logic/mastery.js. Item ids are saved in each person's progress, so never rename one; add new
// items with new ids. Running times are about (theatrical cuts), for the "hours in" tile only. Facts as of Dec 2026.
// The drawings are our own simple shapes (an egg, three hunter's dots), never studio artwork.

const egg = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path class="ms-fill" d="M0-30C-17-30-24-10-24 4c0 16 10 26 24 26s24-10 24-26C24-10 17-30 0-30z"/>
  <path class="ms-line" d="M0-30C-17-30-24-10-24 4c0 16 10 26 24 26s24-10 24-26C24-10 17-30 0-30zM-11-24L0-14l11-10M0-14v-16"/>
  <path class="ms-line" d="M-15 6c5 4 25 4 30 0" opacity=".5"/></g>`;
const dots = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" class="ms-dots">
  <circle cx="0" cy="-12" r="4.5"/><circle cx="-10.5" cy="6" r="4.5"/><circle cx="10.5" cy="6" r="4.5"/></g>`;

export const avp = {
  id: "avp",
  name: "Alien vs Predator",
  tagline: "From the Nostromo to the Badlands",
  blurb: "Two monster franchises that share one universe: the xenomorph, the Yautja hunters, and where they meet.",
  tint: "--s3",
  ranks: ["Stowaway", "Crew member", "Colonial Marine", "Blooded", "Elite", "Ancient"],
  art: () => `<svg viewBox="0 0 120 120" class="ms-emblem"><circle cx="60" cy="60" r="56" class="ms-ring"/>${egg(52, 64, 1.15)}${dots(86, 38, .9)}</svg>`,
  trackArt: {
    alien: () => `<svg viewBox="0 0 64 64">${egg(32, 34, .85)}</svg>`,
    predator: () => `<svg viewBox="0 0 64 64">${dots(32, 36, 1.5)}</svg>`,
    crossover: () => `<svg viewBox="0 0 64 64">${egg(24, 36, .6)}${dots(44, 30, .9)}</svg>`,
    deeper: () => `<svg viewBox="0 0 64 64"><path class="ms-fill" d="M12 16h16a6 6 0 0 1 6 6v28a5 5 0 0 0-5-5H12zM52 16H38a6 6 0 0 0-6 6v28a5 5 0 0 1 5-5h15z"/><path class="ms-line" d="M12 16h16a6 6 0 0 1 6 6v28a5 5 0 0 0-5-5H12zM52 16H38a6 6 0 0 0-6 6v28a5 5 0 0 1 5-5h15z"/></svg>`,
  },
  tracks: [
    { id: "alien", name: "The Alien films", badge: "Survivor", intro: "The core. Start here, in this order.", items: [
      { id: "alien-1979", title: "Alien", year: 1979, kind: "film", mins: 117, note: "Slow-burn horror, and the one that started it all." },
      { id: "aliens-1986", title: "Aliens", year: 1986, kind: "film", mins: 137, note: "James Cameron's action sequel, with the Colonial Marines." },
      { id: "alien3-1992", title: "Alien 3", year: 1992, kind: "film", mins: 114, note: "Darker.", tip: "If you can, watch the Assembly Cut." },
      { id: "resurrection-1997", title: "Alien Resurrection", year: 1997, kind: "film", mins: 109, note: "The weird one." },
      { id: "prometheus-2012", title: "Prometheus", year: 2012, kind: "film", mins: 124, note: "Ridley Scott's first prequel: who made the xenomorph?" },
      { id: "covenant-2017", title: "Alien: Covenant", year: 2017, kind: "film", mins: 122, note: "The second prequel, picking up after Prometheus." },
      { id: "romulus-2024", title: "Alien: Romulus", year: 2024, kind: "film", mins: 119, note: "Set between Alien and Aliens, and a good modern return." },
      { id: "earth-2025", title: "Alien: Earth", year: 2025, kind: "series", mins: 480, note: "The TV series (FX / Hulu).", tip: "On the timeline it sits closest to Prometheus and Covenant, so watch it after those." },
    ] },
    { id: "predator", name: "The Predator films", badge: "Trophy hunter", intro: "The hunters' side of the story.", items: [
      { id: "predator-1987", title: "Predator", year: 1987, kind: "film", mins: 107, note: "Arnold in the jungle, a classic." },
      { id: "predator2-1990", title: "Predator 2", year: 1990, kind: "film", mins: 108, note: "The hunt moves to a city: Los Angeles.", tip: "Watch the ending closely: there's a famous Alien easter egg." },
      { id: "predators-2010", title: "Predators", year: 2010, kind: "film", mins: 107, note: "A group of killers dropped on a hunting planet." },
      { id: "the-predator-2018", title: "The Predator", year: 2018, kind: "film", mins: 107, optional: true, note: "The weakest one, honestly.", tip: "Skip it if you're short on time. Skipping doesn't count against you." },
      { id: "prey-2022", title: "Prey", year: 2022, kind: "film", mins: 99, note: "A Comanche warrior against a Predator. Many fans say it's the best." },
      { id: "killers-2025", title: "Predator: Killer of Killers", year: 2025, kind: "film", mins: 85, note: "An animated anthology of hunts across history." },
      { id: "badlands-2025", title: "Predator: Badlands", year: 2025, kind: "film", mins: 107, note: "For the first time, a Predator is the main character.", tip: "Dan Trachtenberg directed Prey, Killer of Killers and Badlands, and he's credited with bringing the series back." },
    ] },
    { id: "crossover", name: "The crossovers", badge: "Caught in the crossfire", intro: "Fans mostly treat these two as non-canon and they're pretty weak, but they're still part of the franchise.", items: [
      { id: "avp-2004", title: "Alien vs. Predator", year: 2004, kind: "film", mins: 101, note: "The first time the two meet on screen, under the Antarctic ice." },
      { id: "avpr-2007", title: "Aliens vs. Predator: Requiem", year: 2007, kind: "film", mins: 94, note: "The fight comes to a small American town.", tip: "Promos for Badlands and Alien: Earth have fans guessing a new crossover is coming." },
    ] },
    { id: "deeper", name: "Going deeper", badge: "Lore keeper", intro: "To really know your stuff: the game, the comics and the lore.", items: [
      { id: "isolation-2014", title: "Alien: Isolation", year: 2014, kind: "game", mins: 1200, note: "A must, and the best Alien game.", tip: "A sequel, Alien: Isolation 2, is being made by Creative Assembly and Sega." },
      { id: "darkhorse-comics", title: "The classic AvP comics (Dark Horse)", kind: "comic", note: "Where Aliens vs Predator began, before the films." },
      { id: "marvel-comics", title: "Today's Alien and Predator comics (Marvel)", kind: "comic", note: "Marvel handles both series now.", tip: "A four-issue Predator vs. Punisher crossover was announced at SDCC 2026." },
      { id: "xenopedia", title: "Xenopedia and the Yautja wiki", kind: "lore", note: "The Fandom wikis: the Engineers, Weyland-Yutani, Yautja culture.", link: "https://avp.fandom.com/" },
      { id: "avpcentral", title: "AvPCentral", kind: "lore", note: "News and lore for both series in one place.", link: "https://www.avpcentral.com/" },
    ] },
  ],
  credit: "Watch order from a fan guide (AvPCentral, Monster Complex). Running times are about, for the theatrical cuts.",
};
