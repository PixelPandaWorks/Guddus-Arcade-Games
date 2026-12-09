export type HowToPlayGameId =
  | 'sonar'
  | 'symbiosis'
  | 'paradox'
  | 'umbra'
  | 'cipher'
  | 'yahtzee'
  | 'eclipse'
  | 'enigma'
  | 'override'
  | 'mrwhite'
  | 'battleship'
  | 'connect4'
  | 'minigolf'
  | 'wordladder'
  | 'snakesladders'
  | 'secretsanta'
  | 'charades';

export interface HowToPlayStep {
  label: string;
  text: string;
}

export interface HowToPlayGuide {
  id: HowToPlayGameId;
  title: string;
  tagline: string;
  theme: 'dark' | 'light';
  accentClass: string;
  buttonClass: string;
  steps: HowToPlayStep[];
  tip: string;
}

export const HOW_TO_PLAY_GUIDES: Record<HowToPlayGameId, HowToPlayGuide> = {
  sonar: {
    id: 'sonar',
    title: 'SONAR',
    tagline: 'Navigate a pitch-black maze by sound alone.',
    theme: 'dark',
    accentClass: 'text-white',
    buttonClass: 'bg-white text-black hover:bg-neutral-200',
    steps: [
      {
        label: 'Goal',
        text: 'Find and reach the glowing exit tile in each maze without colliding with hunting Echoes.',
      },
      {
        label: 'Move',
        text: 'Use WASD or Arrow Keys on desktop, or swipe in any direction on touchscreens.',
      },
      {
        label: 'Ping',
        text: 'Press Spacebar or tap the screen to emit a sonar wave that briefly illuminates walls and the exit.',
      },
    ],
    tip: 'Every ping alerts nearby Echoes (within 10 tiles) to move toward your position—ping only when you need to.',
  },

  symbiosis: {
    id: 'symbiosis',
    title: 'SYMBIOSIS',
    tagline: 'Match falling shapes with their twin orbs.',
    theme: 'dark',
    accentClass: 'text-white',
    buttonClass: 'bg-white text-black hover:bg-neutral-200',
    steps: [
      {
        label: 'Goal',
        text: 'Catch every incoming shape with the matching orb: Solid orb catches Solid shapes; Hollow ring catches Hollow shapes.',
      },
      {
        label: 'Controls',
        text: 'Click/tap anywhere or press Space / Enter to swap the left and right orbs instantly.',
      },
      {
        label: 'Watch Out',
        text: 'A single mismatch ends the run, and fall speed climbs steadily with your score.',
      },
    ],
    tip: 'When identical shapes appear in both lanes, they are staggered vertically—catch the lower one first, then swap fast.',
  },

  paradox: {
    id: 'paradox',
    title: 'PARADOX',
    tagline: 'Scrub time forward and backward to survive.',
    theme: 'dark',
    accentClass: 'text-white',
    buttonClass: 'bg-white text-black hover:bg-neutral-200',
    steps: [
      {
        label: 'Goal',
        text: 'Guide your runner to the end of each level without getting hit by moving pistons or laser beams.',
      },
      {
        label: 'Controls',
        text: 'Press and hold anywhere, then drag left to rewind obstacle time or drag right to fast-forward it.',
      },
      {
        label: 'Normal Flow',
        text: 'Release your pointer at any time to snap world time back to normal 1× speed.',
      },
    ],
    tip: 'Your runner keeps advancing while you bend obstacle time—scrub cycles so pistons open and lasers turn off right as you cross.',
  },

  umbra: {
    id: 'umbra',
    title: 'UMBRA',
    tagline: 'Hide in the shadows to escape blinding light.',
    theme: 'light',
    accentClass: 'text-slate-900',
    buttonClass: 'bg-slate-900 text-white hover:bg-slate-800',
    steps: [
      {
        label: 'Goal',
        text: 'Survive as long as possible by staying inside the dark shadows cast by falling black monoliths.',
      },
      {
        label: 'Controls',
        text: 'Press and drag anywhere on screen like a virtual joystick to accelerate your core in any direction.',
      },
      {
        label: 'Exposure',
        text: 'Stepping into the white light rapidly drains your health—stay shaded to recover and keep scoring.',
      },
    ],
    tip: 'Plan ahead and glide smoothly into the next falling monolith’s shadow before your current cover scrolls away.',
  },

  cipher: {
    id: 'cipher',
    title: 'CIPHER',
    tagline: 'Memorize the sequence and shatter the closing ring.',
    theme: 'dark',
    accentClass: 'text-white',
    buttonClass: 'bg-white text-black hover:bg-neutral-200',
    steps: [
      {
        label: 'Memorize',
        text: 'Study the sequence of Circles, Squares, and Triangles flashed at the center before it fades.',
      },
      {
        label: 'Input',
        text: 'Click or tap the matching shapes around the rotating outer ring in the exact order shown.',
      },
      {
        label: 'Penalty',
        text: 'Tapping the wrong shape resets your current sequence and pulls the closing ring inward.',
      },
    ],
    tip: 'Complete the full sequence before the shrinking ring hits your core to shatter it and advance to the next level.',
  },

  yahtzee: {
    id: 'yahtzee',
    title: 'YAHTZEE',
    tagline: 'Roll combinations and top the 13-round scorecard.',
    theme: 'dark',
    accentClass: 'text-emerald-400',
    buttonClass: 'bg-emerald-500 text-black hover:bg-emerald-400',
    steps: [
      {
        label: 'Roll & Keep',
        text: 'You get up to 3 rolls per turn with 5 dice. Click any die to lock/keep it between rolls.',
      },
      {
        label: 'Score a Row',
        text: 'After rolling, pick one open category on the scorecard (Ones–Sixes, Straights, Full House, Yahtzee, or Chance).',
      },
      {
        label: 'Online Play',
        text: 'Enter a username to create a room or join a friend via room link; highest total after 13 rounds wins.',
      },
    ],
    tip: 'Reach 63 or more points across the Upper Section (Ones through Sixes) to unlock a +35 point bonus.',
  },

  eclipse: {
    id: 'eclipse',
    title: 'ECLIPSE',
    tagline: 'Skim the event horizon for high-risk score multipliers.',
    theme: 'dark',
    accentClass: 'text-cyan-400',
    buttonClass: 'bg-cyan-400 text-black hover:bg-cyan-300',
    steps: [
      {
        label: 'Controls',
        text: 'Press and hold anywhere on screen to thrust outward away from the black hole; release to let gravity pull you in.',
      },
      {
        label: 'Multiplier',
        text: 'Orbiting closer to the center makes you spin faster and boosts your score multiplier dramatically.',
      },
      {
        label: 'Hazards',
        text: 'Avoid colliding with incoming asteroids and never let gravity pull you into the central singularity.',
      },
    ],
    tip: 'Use short feathered taps to hold a tight inner orbit, then thrust outward early to dodge red asteroid clusters.',
  },

  enigma: {
    id: 'enigma',
    title: 'ENIGMA',
    tagline: 'Crack the secret 4-color code in 8 guesses.',
    theme: 'dark',
    accentClass: 'text-fuchsia-400',
    buttonClass: 'bg-fuchsia-500 text-white hover:bg-fuchsia-400',
    steps: [
      {
        label: 'Make a Guess',
        text: 'Pick 4 colors (or press keys 1–6) and submit. Play solo against the computer or set a secret code to challenge a friend.',
      },
      {
        label: 'Read Feedback',
        text: 'Each glowing cyan peg means a right color in the exact spot. Each hollow ring means a right color in the wrong spot.',
      },
      {
        label: 'Win Condition',
        text: 'Use deduction to get all 4 exact cyan pegs within 8 attempts.',
      },
    ],
    tip: 'Colors can repeat in the secret code—use your first two guesses to test all 6 colors quickly.',
  },

  override: {
    id: 'override',
    title: 'OVERRIDE',
    tagline: 'Fast-paced online card shedding for 2–4 players.',
    theme: 'dark',
    accentClass: 'text-purple-400',
    buttonClass: 'bg-purple-500 text-white hover:bg-purple-400',
    steps: [
      {
        label: 'Match & Play',
        text: 'On your turn, play a card that matches the discard pile’s active color or number/symbol—or draw a card if you have no match.',
      },
      {
        label: 'Action Cards',
        text: 'Skip, Reverse, Draw +2, Wild (choose color), and Wild +4 disrupt the next player’s turn.',
      },
      {
        label: 'Win Condition',
        text: 'Empty your hand first! Don’t forget to trigger the alert when dropping down to your last card.',
      },
    ],
    tip: 'Save Wild cards for moments when you are locked out of the active suit or need to close out your final turn.',
  },

  mrwhite: {
    id: 'mrwhite',
    title: 'MR. WHITE',
    tagline: 'Spot the hidden infiltrator before they blend in.',
    theme: 'dark',
    accentClass: 'text-white',
    buttonClass: 'bg-white text-black hover:bg-neutral-200',
    steps: [
      {
        label: 'Secret Words',
        text: 'Civilians all share the same secret word, an optional Undercover gets a closely related word, and Mr. White gets no word at all. Offline, tap your own name from the list to view your popup privately.',
      },
      {
        label: 'Clues & Discussion',
        text: 'Take turns giving a subtle spoken clue (in person or on a call) without making the word too obvious to Mr. White.',
      },
      {
        label: 'Vote & Eliminate',
        text: 'Online, every alive player (including the host) votes on the board and the host eliminates the most-voted player. Eliminated players are marked red and their role is revealed.',
      },
    ],
    tip: 'Once Mr. White is eliminated, they are out immediately—no final word guess! Blend in carefully without sounding too vague or too specific.',
  },

  battleship: {
    id: 'battleship',
    title: 'Battleship',
    tagline: 'Position your 5-ship fleet and sink the enemy armada.',
    theme: 'dark',
    accentClass: 'text-sky-400',
    buttonClass: 'bg-sky-500 text-slate-950 hover:bg-sky-400',
    steps: [
      {
        label: 'Deploy Fleet',
        text: 'Select each of your 5 ships and tap a square on the 10×10 ocean grid to place it. Tap Rotate (or press R) to flip orientation, or tap Randomize.',
      },
      {
        label: 'Fire on Radar',
        text: 'Take turns tapping coordinates on Enemy Radar. Red pegs mark hits, white pegs mark misses, and sunk ships are crossed off.',
      },
      {
        label: 'Modes',
        text: 'Play Pass & Play (with a privacy handoff screen), vs. Computer AI, or Online with private ship layouts.',
      },
    ],
    tip: 'Once you score a hit, fire at adjacent North/South/East/West squares to trace the hull and sink the entire ship.',
  },

  connect4: {
    id: 'connect4',
    title: 'Connect 4',
    tagline: 'Drop discs and line up four in a row to win.',
    theme: 'dark',
    accentClass: 'text-blue-400',
    buttonClass: 'bg-blue-500 text-white hover:bg-blue-400',
    steps: [
      {
        label: 'Drop a Disc',
        text: 'Hover or tap any of the 7 columns to drop your Red or Yellow disc into the lowest open slot.',
      },
      {
        label: 'Win Condition',
        text: 'Be the first player to connect 4 of your discs horizontally, vertically, or diagonally.',
      },
      {
        label: 'Modes',
        text: 'Play Pass & Play on one screen, challenge the Computer AI, or start a 6-digit Online room.',
      },
    ],
    tip: 'Controlling the center column gives you the most diagonal and horizontal lines to create double threats.',
  },

  minigolf: {
    id: 'minigolf',
    title: 'Mini Golf',
    tagline: 'Conquer 9 handcrafted holes in the fewest strokes.',
    theme: 'dark',
    accentClass: 'text-emerald-400',
    buttonClass: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400',
    steps: [
      {
        label: 'Aim & Putt',
        text: 'Click or touch anywhere on the course and drag backward to set direction and power, then release to strike your ball.',
      },
      {
        label: 'Course Hazards',
        text: 'Bank off cedar walls and round bumpers, avoid slow golden sand traps, time moving gates, and stay out of blue water (+1 penalty stroke).',
      },
      {
        label: '2–4 Players',
        text: 'Play 9 holes with Pass & Play, add 1–3 CPU golfers, or host a 2–4 player Online match. Lowest total score wins.',
      },
    ],
    tip: 'Fast putts can lip out of the cup—ease up on short putts so your ball drops cleanly into the hole.',
  },

  wordladder: {
    id: 'wordladder',
    title: 'Word Ladder',
    tagline: 'Transform the start word into the target word one letter at a time.',
    theme: 'dark',
    accentClass: 'text-amber-400',
    buttonClass: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
    steps: [
      {
        label: 'One Letter at a Time',
        text: 'Each rung must be a valid English word that changes exactly 1 letter from the previous word (e.g., CAT → COT → DOT → DOG).',
      },
      {
        label: 'Quick Input',
        text: 'Tap any letter slot in the active row to replace just that single letter, or type a full word with your keyboard and press Enter.',
      },
      {
        label: '3, 4 & 5 Letters + Hints',
        text: 'Switch between 3L, 4L, and 5L puzzles anytime. Tap Hint once to highlight which letter to swap, and tap again to reveal the next optimal word.',
      },
    ],
    tip: 'Green tiles match the target word in the right spot—try locking in matching letters early to hit optimal par.',
  },

  snakesladders: {
    id: 'snakesladders',
    title: 'Snakes & Ladders',
    tagline: 'Race to square 100 while climbing ladders and dodging snakes.',
    theme: 'dark',
    accentClass: 'text-emerald-400',
    buttonClass: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400',
    steps: [
      {
        label: 'Roll & Advance',
        text: 'Take turns rolling the die to move your token across the 10×10 serpentine board from 1 to 100.',
      },
      {
        label: 'Ladders & Snakes',
        text: 'Land on the base of an amber ladder to climb ahead instantly; land on a snake head and you slide down to its tail.',
      },
      {
        label: 'Bonus 6 & Exact 100',
        text: 'Rolling a 6 earns a bonus roll (but three 6s in a row forfeit the turn). You must land on 100 with an exact roll to win.',
      },
    ],
    tip: 'Play with 2–4 players in Offline Pass & Play, mix in CPU bots, or host a 6-digit Online room with an invite link.',
  },

  secretsanta: {
    id: 'secretsanta',
    title: 'Secret Santa',
    tagline: 'Draw secret gift recipients with exclusion rules and optional budget.',
    theme: 'dark',
    accentClass: 'text-rose-400',
    buttonClass: 'bg-rose-500 text-white hover:bg-rose-400',
    steps: [
      {
        label: 'Open Online Waitlist',
        text: 'In Online mode, no room code is needed—share the link and let everyone enter their name to join or exit the waitlist freely before the scheduled reveal.',
      },
      {
        label: 'Host-Scheduled Reveal',
        text: 'Only the host can set or change the unlock date and time. Secret names stay locked until that exact time, when each waitlisted person privately opens their own match.',
      },
      {
        label: 'Offline Pass-the-Phone',
        text: 'Need an instant local draw? Use Offline mode to add 3–30 names, set a budget or exclusion pairs, and tap each card once—after closing, the card fades and locks.',
      },
    ],
    tip: 'Come back using the same browser/device when the countdown hits zero so your spot on the online waitlist is recognized automatically.',
  },

  charades: {
    id: 'charades',
    title: 'Charades',
    tagline: 'Act out movies, songs, idioms, and custom AI themes before time runs out.',
    theme: 'dark',
    accentClass: 'text-fuchsia-400',
    buttonClass: 'bg-fuchsia-500 text-white hover:bg-fuchsia-400',
    steps: [
      {
        label: '1,100+ Cards & Custom AI Themes',
        text: 'Mix any of the 10 expanded offline decks—Hollywood, Bollywood, English & Hindi Songs, Sports, Animals, Objects, Idioms, Actions, and Food—or generate brand-new AI cards for any custom topic.',
      },
      {
        label: 'Act Without Speaking',
        text: 'Hand the screen to the actor so guessers cannot peek. Mime the prompt using gestures and word-count fingers—cards never repeat during an active session!',
      },
      {
        label: 'Score & Review',
        text: 'Tap Got It! (+1) as soon as your team guesses right, or Pass to move on. After the buzzer, tap any card in the summary to fix close calls.',
      },
    ],
    tip: 'Use the word-count pill on each card to hold up how many words are in the title, and tap the eye icon anytime if someone walks behind you.',
  },
};
