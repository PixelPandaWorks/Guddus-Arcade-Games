export type WordLength = 3 | 4 | 5;

export interface WordLadderPuzzle {
  length: WordLength;
  startWord: string;
  targetWord: string;
  optimalPath: string[];
}

export interface WordLadderHint {
  nextWord: string;
  changedIndex: number;
  remainingSteps: number;
}

const SEEN_STORAGE_KEY = 'arcadia_word_ladder_seen_v1';

// Curated everyday English words organized by rhyming/pattern groups so the
// 1-letter-edit graph stays densely connected and puzzles feel intuitive.
const WORDS_3_GROUPS: string[][] = [
  ['CAT', 'BAT', 'HAT', 'MAT', 'PAT', 'RAT', 'SAT', 'VAT', 'FAT', 'OAT'],
  ['COT', 'DOT', 'GOT', 'HOT', 'JOT', 'LOT', 'NOT', 'POT', 'ROT', 'TOT'],
  ['DOG', 'BOG', 'COG', 'FOG', 'HOG', 'JOG', 'LOG'],
  ['BIG', 'DIG', 'FIG', 'GIG', 'JIG', 'PIG', 'RIG', 'WIG'],
  ['BAG', 'GAG', 'HAG', 'LAG', 'NAG', 'RAG', 'SAG', 'TAG', 'WAG'],
  ['BUG', 'DUG', 'HUG', 'JUG', 'LUG', 'MUG', 'PUG', 'RUG', 'TUG'],
  ['BED', 'FED', 'LED', 'RED', 'WED', 'TED'],
  ['BAD', 'DAD', 'FAD', 'HAD', 'LAD', 'MAD', 'PAD', 'SAD'],
  ['BID', 'DID', 'HID', 'KID', 'LID', 'RID', 'MID'],
  ['COD', 'GOD', 'MOD', 'NOD', 'POD', 'ROD', 'SOD'],
  ['BUD', 'CUD', 'DUD', 'MUD', 'SUD'],
  ['BAN', 'CAN', 'FAN', 'MAN', 'PAN', 'RAN', 'TAN', 'VAN'],
  ['BEN', 'DEN', 'HEN', 'MEN', 'PEN', 'TEN', 'YEN', 'ZEN'],
  ['BIN', 'DIN', 'FIN', 'GIN', 'KIN', 'PIN', 'SIN', 'TIN', 'WIN'],
  ['BUN', 'FUN', 'GUN', 'NUN', 'PUN', 'RUN', 'SUN'],
  ['BAR', 'CAR', 'EAR', 'FAR', 'JAR', 'MAR', 'OAR', 'PAR', 'TAR', 'WAR'],
  ['CAP', 'GAP', 'LAP', 'MAP', 'NAP', 'RAP', 'SAP', 'TAP', 'ZAP'],
  ['DIP', 'HIP', 'LIP', 'NIP', 'PIP', 'RIP', 'SIP', 'TIP', 'ZIP'],
  ['COP', 'HOP', 'LOP', 'MOP', 'POP', 'TOP', 'BOP'],
  ['CUP', 'PUP', 'SUP', 'YUP'],
  ['BET', 'GET', 'JET', 'LET', 'MET', 'NET', 'PET', 'SET', 'VET', 'WET', 'YET'],
  ['BIT', 'FIT', 'HIT', 'KIT', 'LIT', 'PIT', 'SIT', 'WIT'],
  ['BUT', 'CUT', 'GUT', 'HUT', 'JUT', 'NUT', 'RUT'],
  ['BAY', 'DAY', 'HAY', 'JAY', 'LAY', 'MAY', 'NAY', 'PAY', 'RAY', 'SAY', 'WAY'],
  ['BOW', 'COW', 'HOW', 'LOW', 'MOW', 'NOW', 'POW', 'ROW', 'SOW', 'TOW', 'VOW', 'WOW'],
  ['CAW', 'JAW', 'LAW', 'MAW', 'PAW', 'RAW', 'SAW', 'YAW'],
  ['BOY', 'COY', 'JOY', 'SOY', 'TOY'],
  ['DRY', 'FRY', 'PRY', 'SHY', 'SKY', 'SLY', 'SPY', 'TRY', 'WHY', 'CRY', 'FLY', 'PLY'],
  ['COB', 'FOB', 'GOB', 'HOB', 'JOB', 'LOB', 'MOB', 'ROB', 'SOB'],
  ['CAB', 'DAB', 'FAB', 'GAB', 'JAB', 'LAB', 'NAB', 'TAB'],
  ['CUB', 'DUB', 'HUB', 'PUB', 'RUB', 'SUB', 'TUB'],
  ['DAM', 'HAM', 'JAM', 'RAM', 'YAM'],
  ['DIM', 'HIM', 'RIM', 'GUM', 'HUM', 'MUM', 'SUM', 'YUM', 'GYM'],
  ['BEE', 'FEE', 'LEE', 'SEE', 'TEE', 'WEE', 'SEA', 'TEA', 'PEA'],
  ['ACE', 'AGE', 'APE', 'ARE', 'ATE', 'AWE', 'AXE', 'ALE', 'AVE'],
  ['ICE', 'IRE', 'ORE', 'ODE', 'ONE', 'OWE', 'USE', 'EVE', 'EYE', 'DYE', 'RYE', 'LYE'],
  ['DEW', 'FEW', 'HEW', 'MEW', 'NEW', 'PEW', 'SEW', 'YEW'],
  ['DIE', 'LIE', 'PIE', 'TIE', 'VIE', 'FOE', 'HOE', 'ROE', 'TOE', 'WOE'],
  ['AIR', 'FIR', 'SIR', 'FUR', 'HER', 'PER', 'CUR'],
  ['ALL', 'ELL', 'ILL', 'OIL', 'OLD', 'ODD', 'ADD', 'AND', 'END', 'ANT', 'ART', 'ACT', 'APT'],
  ['ARM', 'AIM', 'ARK', 'ASK', 'OAK', 'OAT', 'OAF', 'OUR', 'OUT', 'OWN', 'OWL'],
  ['BOX', 'FOX', 'POX', 'FIX', 'MIX', 'SIX', 'FAX', 'LAX', 'MAX', 'TAX', 'WAX', 'HEX', 'VEX'],
  ['BUS', 'GAS', 'HAS', 'HIS', 'WAS', 'YES', 'PUS'],
  ['EGG', 'EGO', 'ELM', 'EMU', 'ERA', 'EAR', 'EAT', 'EBB', 'EEL', 'ELF', 'ELK'],
  ['FEW', 'FLU', 'FOR', 'GEL', 'GEM', 'GNU', 'HEY', 'HUE', 'ICY', 'IMP', 'INK', 'INN', 'ION', 'IRK', 'IVY'],
  ['KEG', 'KEY', 'LEG', 'PEG', 'BEG', 'OAK', 'OHM', 'OPT', 'ORB', 'OFF', 'OFT'],
  ['PRO', 'SKI', 'SPA', 'STY', 'THE', 'THY', 'TOO', 'TWO', 'URN', 'VIA', 'WEB', 'WHO', 'WOK', 'WON', 'WOO', 'YAK', 'YOU', 'ZOO'],
];

const WORDS_4_GROUPS: string[][] = [
  ['COLD', 'BOLD', 'FOLD', 'GOLD', 'HOLD', 'MOLD', 'SOLD', 'TOLD'],
  ['CORD', 'FORD', 'LORD', 'WORD', 'WARD', 'WARM', 'FARM', 'HARM', 'CHAR'],
  ['CARD', 'BARD', 'HARD', 'LARD', 'YARD', 'CART', 'DART', 'PART', 'TART'],
  ['CARE', 'BARE', 'DARE', 'FARE', 'HARE', 'MARE', 'PARE', 'RARE', 'WARE'],
  ['DARK', 'BARK', 'LARK', 'MARK', 'PARK', 'FORK', 'CORK', 'PORK', 'WORK'],
  ['HEAD', 'BEAD', 'DEAD', 'LEAD', 'READ', 'HEAL', 'DEAL', 'MEAL', 'PEAL', 'REAL', 'SEAL', 'TEAL', 'VEAL', 'ZEAL'],
  ['TAIL', 'BAIL', 'FAIL', 'GAIL', 'HAIL', 'JAIL', 'MAIL', 'NAIL', 'PAIL', 'RAIL', 'SAIL', 'WAIL'],
  ['TALL', 'BALL', 'CALL', 'FALL', 'GALL', 'HALL', 'MALL', 'WALL'],
  ['TELL', 'BELL', 'CELL', 'DELL', 'FELL', 'SELL', 'WELL', 'YELL'],
  ['TILL', 'BILL', 'DILL', 'FILL', 'GILL', 'HILL', 'MILL', 'PILL', 'SILL', 'WILL'],
  ['TOLL', 'BOLL', 'DOLL', 'POLL', 'ROLL', 'FULL', 'BULL', 'DULL', 'GULL', 'HULL', 'LULL', 'MULL', 'PULL'],
  ['LOAD', 'GOAD', 'ROAD', 'TOAD', 'LOAF', 'LOAN', 'LOAM', 'GOAL', 'COAL', 'FOAL'],
  ['LOVE', 'COVE', 'DOVE', 'MOVE', 'ROVE', 'WOVE', 'LIVE', 'DIVE', 'FIVE', 'GIVE', 'HIVE'],
  ['LAVE', 'CAVE', 'GAVE', 'HAVE', 'PAVE', 'RAVE', 'SAVE', 'WAVE'],
  ['LATE', 'DATE', 'FATE', 'GATE', 'HATE', 'MATE', 'RATE', 'SATE'],
  ['LAKE', 'BAKE', 'CAKE', 'FAKE', 'MAKE', 'RAKE', 'SAKE', 'TAKE', 'WAKE'],
  ['LIKE', 'BIKE', 'DIKE', 'HIKE', 'MIKE', 'PIKE', 'TIKE'],
  ['LINE', 'DINE', 'FINE', 'MINE', 'NINE', 'PINE', 'VINE', 'WINE'],
  ['LONE', 'BONE', 'CONE', 'DONE', 'GONE', 'HONE', 'NONE', 'TONE', 'ZONE'],
  ['LONG', 'BONG', 'GONG', 'SONG', 'TONG', 'RING', 'KING', 'PING', 'SING', 'WING', 'DING'],
  ['FIRE', 'DIRE', 'HIRE', 'MIRE', 'SIRE', 'TIRE', 'WIRE'],
  ['FOUR', 'FOUL', 'FOOL', 'FOOT', 'FORT', 'FORE', 'CORE', 'BORE', 'MORE', 'PORE', 'SORE', 'TORE', 'WORE'],
  ['COOL', 'POOL', 'TOOL', 'WOOL', 'BOOT', 'HOOT', 'LOOT', 'MOOT', 'ROOT', 'SOOT'],
  ['BOOK', 'COOK', 'HOOK', 'LOOK', 'NOOK', 'ROOK', 'TOOK'],
  ['BOOM', 'DOOM', 'LOOM', 'ROOM', 'ZOOM', 'MOON', 'COON', 'GOON', 'LOON', 'NOON', 'SOON'],
  ['FISH', 'DISH', 'WISH', 'FIST', 'LIST', 'MIST', 'FAST', 'CAST', 'LAST', 'MAST', 'PAST', 'VAST'],
  ['LOST', 'COST', 'HOST', 'MOST', 'POST', 'LUST', 'BUST', 'DUST', 'GUST', 'JUST', 'MUST', 'RUST'],
  ['HAND', 'BAND', 'LAND', 'SAND', 'WAND', 'LEND', 'BEND', 'FEND', 'MEND', 'REND', 'SEND', 'TEND', 'WEND'],
  ['FIND', 'BIND', 'HIND', 'KIND', 'MIND', 'RIND', 'WIND', 'WING', 'WINK', 'LINK', 'MINK', 'PINK', 'RINK', 'SINK'],
  ['RAIN', 'GAIN', 'MAIN', 'PAIN', 'VAIN', 'WAIN', 'LAIN', 'LAID', 'MAID', 'PAID', 'RAID', 'SAID'],
  ['SHIP', 'CHIP', 'CLIP', 'DRIP', 'FLIP', 'GRIP', 'SKIP', 'SLIP', 'SNIP', 'TRIP', 'WHIP'],
  ['SHOP', 'CHOP', 'CLOP', 'CROP', 'DROP', 'FLOP', 'PLOP', 'PROP', 'SLOP', 'STOP'],
  ['SHOT', 'BLOT', 'CLOT', 'KNOT', 'PLOT', 'SLOT', 'SPOT', 'TROT', 'SHOE', 'SHOW', 'SNOW', 'SLOW', 'GLOW', 'FLOW', 'BLOW', 'CROW', 'GROW', 'KNOW', 'PROW'],
  ['TIME', 'DIME', 'LIME', 'MIME', 'RIME', 'TAME', 'CAME', 'DAME', 'FAME', 'GAME', 'LAME', 'NAME', 'SAME'],
  ['GALE', 'BALE', 'DALE', 'HALE', 'MALE', 'PALE', 'SALE', 'TALE', 'VALE'],
  ['GATE', 'GAVE', 'GAZE', 'DAZE', 'FAZE', 'HAZE', 'LAZE', 'MAZE', 'RAZE'],
  ['BACK', 'HACK', 'JACK', 'LACK', 'PACK', 'RACK', 'SACK', 'TACK'],
  ['DECK', 'HECK', 'NECK', 'PECK', 'KICK', 'LICK', 'NICK', 'PICK', 'RICK', 'SICK', 'TICK', 'WICK'],
  ['LOCK', 'COCK', 'DOCK', 'HOCK', 'MOCK', 'ROCK', 'SOCK', 'BUCK', 'DUCK', 'LUCK', 'MUCK', 'PUCK', 'RUCK', 'TUCK'],
  ['BANK', 'DANK', 'HANK', 'LANK', 'RANK', 'SANK', 'TANK', 'YANK'],
  ['BENT', 'CENT', 'DENT', 'LENT', 'RENT', 'SENT', 'TENT', 'VENT', 'WENT'],
  ['BEST', 'FEST', 'JEST', 'LEST', 'NEST', 'PEST', 'REST', 'TEST', 'VEST', 'WEST', 'ZEST'],
  ['BEAT', 'FEAT', 'HEAT', 'MEAT', 'NEAT', 'PEAT', 'SEAT', 'TEAT', 'BEAR', 'DEAR', 'FEAR', 'GEAR', 'HEAR', 'NEAR', 'PEAR', 'REAR', 'SEAR', 'TEAR', 'WEAR', 'YEAR'],
  ['BEEF', 'REEF', 'BEEN', 'KEEN', 'SEEN', 'TEEN', 'BEEP', 'DEEP', 'KEEP', 'PEEP', 'SEEP', 'WEEP', 'BEET', 'FEET', 'MEET'],
  ['FEEL', 'HEEL', 'KEEL', 'PEEL', 'REEL', 'DEER', 'BEER', 'JEER', 'LEER', 'PEER', 'SEER', 'VEER'],
  ['BITE', 'CITE', 'KITE', 'MITE', 'RITE', 'SITE', 'HIDE', 'RIDE', 'SIDE', 'TIDE', 'WIDE', 'FILE', 'MILE', 'PILE', 'TILE', 'VILE'],
  ['BOAT', 'COAT', 'GOAT', 'MOAT', 'BORN', 'CORN', 'HORN', 'MORN', 'TORN', 'WORN', 'PORT', 'SORT', 'TORT'],
  ['BUSH', 'GUSH', 'HUSH', 'LUSH', 'MUSH', 'PUSH', 'RUSH', 'CASH', 'BASH', 'DASH', 'GASH', 'HASH', 'LASH', 'MASH', 'RASH', 'SASH', 'WASH'],
  ['CAMP', 'DAMP', 'LAMP', 'RAMP', 'VAMP', 'BUMP', 'DUMP', 'HUMP', 'JUMP', 'LUMP', 'PUMP', 'RUMP'],
  ['CANE', 'BANE', 'JANE', 'LANE', 'MANE', 'PANE', 'SANE', 'VANE', 'WANE'],
  ['CASE', 'BASE', 'VASE', 'CAST', 'CAGE', 'PAGE', 'RAGE', 'SAGE', 'WAGE', 'CAPE', 'TAPE', 'NAPE'],
  ['CHAT', 'FLAT', 'GNAT', 'SLAT', 'SPAT', 'THAT', 'WHAT', 'PLAN', 'CLAN', 'SCAN', 'SPAN', 'SWAN', 'PLAY', 'CLAY', 'FLAY', 'GRAY', 'PRAY', 'SLAY', 'STAY', 'SWAY', 'TRAY'],
  ['STAR', 'SCAR', 'SPAR', 'STIR', 'STEP', 'STEM', 'STEW', 'SHED', 'SLED', 'FLED', 'BLED', 'BRED', 'FREE', 'TREE', 'FLEE', 'KNEE', 'THEE'],
  ['BLUE', 'CLUE', 'FLUE', 'GLUE', 'TRUE', 'BLUR', 'SLUR', 'SOUR', 'POUR', 'TOUR', 'HOUR', 'YOUR'],
  ['RISE', 'WISE', 'ROSE', 'HOSE', 'NOSE', 'POSE', 'DOSE', 'LOSE', 'ROPE', 'COPE', 'DOPE', 'HOPE', 'MOPE', 'POPE', 'NOPE'],
  ['MULE', 'RULE', 'YULE', 'TUBE', 'CUBE', 'LUBE', 'TUNE', 'DUNE', 'JUNE', 'RUNE', 'PURE', 'CURE', 'LURE', 'SURE'],
  ['WOLF', 'GOLF', 'HALF', 'CALF', 'SELF', 'BELT', 'FELT', 'MELT', 'PELT', 'WELT', 'BOLT', 'COLT', 'DOLT', 'JOLT', 'MOLT', 'VOLT'],
  ['BARN', 'DARN', 'YARN', 'EARN', 'BURN', 'TURN', 'FERN', 'HARM', 'TERM', 'WORM', 'FORM', 'NORM', 'DORM'],
  ['SKIN', 'SPIN', 'SHIN', 'THIN', 'TWIN', 'GRIN', 'CHIN', 'SKIP', 'SKID', 'SLID', 'GRID', 'ARID', 'AVID', 'ACID'],
  ['SEED', 'DEED', 'FEED', 'HEED', 'NEED', 'REED', 'WEED', 'SEEM', 'TEEM', 'SEEN', 'SEEK', 'LEEK', 'MEEK', 'PEEK', 'REEK', 'WEEK'],
  ['SOUP', 'COUP', 'LOOP', 'COOP', 'GOOP', 'HOOP', 'POOP', 'SOAP', 'SOAK', 'OAKY', 'SOAR', 'BOAR', 'ROAR'],
  ['IRON', 'ICON', 'INTO', 'ONTO', 'OVER', 'OVEN', 'OPEN', 'EVEN', 'EVER', 'EVIL', 'EXIT', 'EDIT', 'UNIT', 'OMIT'],
  ['ARMY', 'ARTS', 'EARS', 'EAST', 'EASY', 'EATS', 'EDGE', 'ELSE', 'ENDS', 'ENVY', 'EPIC', 'EYES'],
  ['FACE', 'FACT', 'FADE', 'PACE', 'LACE', 'MACE', 'RACE', 'MADE', 'JADE', 'WADE', 'SAFE', 'CAFE'],
  ['FLAG', 'DRAG', 'BRAG', 'CRAG', 'SLAG', 'SNAG', 'STAG', 'SWAG', 'FROG', 'CLOG', 'FLOG', 'GROG', 'SMOG'],
  ['GIFT', 'LIFT', 'RIFT', 'SIFT', 'SOFT', 'LOFT', 'LEFT', 'HEFT', 'DEFT', 'RAFT', 'WAFT', 'DAFT'],
  ['HERO', 'ZERO', 'HERE', 'HERD', 'HERS', 'HEWN', 'HYMN', 'IDEA', 'IDLE', 'IDOL', 'INCH', 'INFO', 'ITEM'],
  ['JAZZ', 'FIZZ', 'BUZZ', 'FUZZ', 'JURY', 'FURY', 'BURY', 'VERY', 'VARY', 'WARY', 'MARY', 'NAVY', 'WAVY'],
  ['LAMB', 'LIMB', 'COMB', 'BOMB', 'TOMB', 'NUMB', 'DUMB', 'CRAB', 'DRAB', 'GRAB', 'SLAB', 'STAB', 'SWAB'],
  ['MASK', 'BASK', 'CASK', 'TASK', 'DESK', 'DISK', 'DUSK', 'HUSK', 'MUSK', 'RUSK', 'RISK', 'BRISK'.slice(0, 4)].filter((w) => w.length === 4),
  ['MILK', 'SILK', 'BULK', 'HULK', 'SULK', 'WALK', 'TALK', 'FOLK', 'YOLK', 'BALK', 'CALK'],
  ['MINT', 'HINT', 'LINT', 'PINT', 'TINT', 'HUNT', 'BUNT', 'PUNT', 'RUNT', 'AUNT', 'FONT', 'WONT'],
  ['PALM', 'BALM', 'CALM', 'HALM', 'HALT', 'MALT', 'SALT', 'WALT'],
  ['PEAK', 'BEAK', 'LEAK', 'TEAK', 'WEAK', 'DEAF', 'LEAF', 'SEAM', 'BEAM', 'REAM', 'TEAM', 'LEAN', 'BEAN', 'DEAN', 'MEAN', 'WEAN'],
  ['PLUM', 'CHUM', 'DRUM', 'GLUM', 'SCUM', 'SLUM', 'SWUM', 'PLUG', 'DRUG', 'SLUG', 'SMUG', 'SNUG', 'THUG'],
  ['POND', 'BOND', 'FOND', 'WAND', 'SONG', 'LONG', 'LUNG', 'BUNG', 'DUNG', 'HUNG', 'RUNG', 'SUNG', 'JUNK', 'BUNK', 'DUNK', 'FUNK', 'HUNK', 'PUNK', 'SUNK'],
  ['RICE', 'DICE', 'LICE', 'MICE', 'NICE', 'VICE', 'RICH', 'INCH', 'ITCH', 'ETCH', 'EACH', 'ARCH'],
  ['SEAL', 'SEAT', 'SECT', 'SELF', 'SELL', 'SEND', 'SENT', 'SHED', 'SHIN', 'SHIP', 'SHOD', 'SHOE', 'SHOP', 'SHOT', 'SHOW', 'SHUT'],
  ['TANK', 'TAPE', 'TAPS', 'TARE', 'TARN', 'TARP', 'TART', 'TASK', 'TAUT', 'TAXI', 'TEAM', 'TEAR', 'TEAS', 'TECH'],
  ['VAST', 'VATS', 'VEAL', 'VEER', 'VEIL', 'VEIN', 'VENT', 'VERB', 'VERY', 'VEST', 'VETO', 'VIAL', 'VIBE', 'VICE', 'VIEW', 'VINE', 'VISA', 'VOID', 'VOLT', 'VOTE'],
  ['WARP', 'WART', 'WARY', 'WASH', 'WASP', 'WAVE', 'WAVY', 'WAXY', 'WEAK', 'WEAL', 'WEAN', 'WEAR', 'WEED', 'WEEK', 'WEEP', 'WELD', 'WELL', 'WELT', 'WENT', 'WEPT', 'WERE', 'WEST'],
];

const WORDS_5_GROUPS: string[][] = [
  ['BLACK', 'BLANK', 'BLINK', 'CLINK', 'CHINK', 'CHINE', 'WHINE', 'WHITE', 'WHILE', 'WHALE', 'SHALE', 'SHALL', 'SMALL', 'STALL', 'STALK', 'STACK', 'SLACK', 'SMACK', 'SNACK', 'TRACK', 'CRACK', 'WRACK', 'BRACK'],
  ['STONE', 'STORE', 'SHORE', 'SHONE', 'PHONE', 'ATONE', 'ALONE', 'CLONE', 'CRONE', 'DRONE', 'PRONE', 'SCONE', 'STOLE', 'STALE', 'STARE', 'SHARE', 'SCORE', 'SCORN', 'SWORN', 'SPORE', 'SNORE', 'SWORE', 'CHORE'],
  ['FLOUR', 'FLOOR', 'FLOOD', 'BLOOD', 'BROOD', 'BROAD', 'BREAD', 'BREAK', 'BLEAK', 'CREAK', 'FREAK', 'SPEAK', 'STEAK', 'SNEAK', 'TWEAK', 'WREAK'],
  ['SLEEP', 'SHEEP', 'SHEET', 'SWEET', 'SWEAT', 'SWELL', 'SMELL', 'SHELL', 'SPELL', 'SWEEP', 'SLEET', 'FLEET', 'GREET', 'CREEP', 'STEEP', 'CHEEP', 'BLEEP'],
  ['SMILE', 'SLIME', 'SLICE', 'SPICE', 'SPACE', 'SPARE', 'SHADE', 'SHAKE', 'STAKE', 'STAGE', 'STAVE', 'SLAVE', 'BRAVE', 'CRAVE', 'GRAVE', 'SHAVE', 'SNAKE', 'BRAKE', 'DRAKE', 'FLAKE', 'QUAKE', 'AWAKE'],
  ['HEART', 'HEARD', 'BEARD', 'BOARD', 'HOARD', 'BRAND', 'GRAND', 'STAND', 'BLAND', 'GLAND', 'START', 'SMART', 'CHART', 'PARTI', 'PARTY', 'EARTH', 'WORTH', 'NORTH', 'FORTH', 'FORTY'],
  ['LIGHT', 'NIGHT', 'SIGHT', 'MIGHT', 'RIGHT', 'FIGHT', 'TIGHT', 'BIGHT', 'EIGHT', 'WIGHT'],
  ['BRAIN', 'TRAIN', 'TRAIL', 'GRAIL', 'GRAIN', 'GROIN', 'DRAIN', 'CHAIN', 'PLAIN', 'SLAIN', 'SPAIN', 'STAIN', 'SWAIN', 'TWAIN', 'CHAIR', 'STAIR', 'FLAIR'],
  ['HOUSE', 'MOUSE', 'MOOSE', 'LOOSE', 'GOOSE', 'NOOSE', 'ROUSE', 'DOUSE', 'LOUSE', 'SOUSE', 'HORSE', 'MORSE', 'WORSE', 'NURSE', 'PURSE', 'CURSE'],
  ['WATER', 'WAFER', 'WAGER', 'EAGER', 'EATER', 'LATER', 'LASER', 'HATER', 'CATER', 'MATER', 'TATER', 'RATER', 'LAYER', 'MAYOR', 'MAJOR', 'MANOR', 'MINOR', 'PAPER', 'PIPER', 'VIPER', 'WIPER', 'WIDER', 'CIDER', 'RIDER', 'RIVER', 'RIVAL'],
  ['GREEN', 'GREED', 'BREED', 'BLEED', 'CREED', 'FREED', 'SPEED', 'STEED', 'TREED', 'QUEEN', 'PREEN', 'SHEEN', 'SKEEN', 'WEENY', 'TEENS', 'SEEDS', 'NEEDS', 'WEEDS', 'FEEDS'],
  ['CLOUD', 'ALOUD', 'PROUD', 'CROWD', 'CLOUT', 'FLOUT', 'GROUT', 'SCOUT', 'SHOUT', 'SNOUT', 'SPOUT', 'STOUT', 'TROUT', 'ABOUT'],
  ['DREAM', 'CREAM', 'GLEAM', 'STEAM', 'BREAM', 'TEAMY', 'STEAL', 'STEEL', 'STEER', 'SHEER', 'CHEER', 'QUEER', 'SNEER', 'WHEEL', 'KNEEL'],
  ['STORM', 'STORK', 'STORY', 'GLORY', 'GORYS', 'SHORT', 'SHIRT', 'SKIRT', 'SPORT', 'SNORT', 'STORT', 'SORTA', 'SWARM', 'CHARM', 'ALARM'],
  ['PLANT', 'PLANE', 'PLACE', 'PLATE', 'SLATE', 'STATE', 'SKATE', 'CRATE', 'GRATE', 'IRATE', 'PRATE', 'FLAME', 'BLAME', 'FRAME', 'SHAME', 'CLAMP', 'CRAMP', 'SCAMP', 'STAMP', 'TRAMP', 'SLANT', 'CHANT', 'GRANT'],
  ['CROWN', 'CLOWN', 'BLOWN', 'BROWN', 'FROWN', 'GROWN', 'DROWN', 'FLOWN', 'SHOWN', 'KNOWN', 'CROWD', 'GROWL', 'PROWL', 'SCOWL'],
  ['BEACH', 'PEACH', 'REACH', 'TEACH', 'LEACH', 'BENCH', 'LUNCH', 'BUNCH', 'HUNCH', 'MUNCH', 'PUNCH', 'PINCH', 'WINCH', 'CINCH', 'FINCH'],
  ['MONEY', 'HONEY', 'BONEY', 'BONES', 'TONES', 'CONES', 'ZONES', 'HONES', 'STONY', 'CRONY', 'PHONY', 'IRONY', 'AGONY', 'EBONY'],
  ['TIGER', 'TIMER', 'TAMER', 'GAMER', 'GAMES', 'NAMES', 'FAMES', 'TAMES', 'LAMES', 'DAMES', 'CAMES', 'LIVER', 'GIVER', 'DIVER', 'FIVER', 'FEVER', 'LEVER', 'NEVER', 'SEVER', 'COVER', 'HOVER', 'LOVER', 'MOVER', 'ROVER', 'POWER', 'TOWER', 'LOWER', 'MOWER', 'SOWER', 'ROWER', 'BOWER'],
  ['APPLE', 'AMPLE', 'APPLY', 'APTLY', 'AMPLY', 'ANGLE', 'ANKLE', 'EAGLE', 'MAPLE', 'TABLE', 'CABLE', 'FABLE', 'GABLE', 'SABLE', 'NOBLE'],
  ['BRICK', 'CRICK', 'PRICK', 'TRICK', 'STICK', 'THICK', 'CHICK', 'CLICK', 'FLICK', 'SLICK', 'QUICK', 'BLOCK', 'CLOCK', 'FLOCK', 'FROCK', 'SHOCK', 'SMOCK', 'STOCK', 'KNOCK', 'CROCK'],
  ['ROUND', 'BOUND', 'FOUND', 'HOUND', 'MOUND', 'POUND', 'SOUND', 'WOUND', 'COUNT', 'MOUNT', 'FOUNT'],
  ['BRING', 'CLING', 'FLING', 'SLING', 'STING', 'SWING', 'THING', 'WRING', 'DRINK', 'BRINK', 'PRINK', 'SLINK', 'STINK', 'THINK', 'SHRINK'.slice(0, 5)].filter((w) => w.length === 5),
  ['CANDY', 'DANDY', 'HANDY', 'RANDY', 'SANDY', 'WINDY', 'CINDY', 'MINDY', 'SUNNY', 'BUNNY', 'FUNNY', 'RUNNY', 'PENNY', 'JENNY', 'BERRY', 'FERRY', 'MERRY', 'PERRY', 'TERRY', 'WORRY', 'SORRY', 'LORRY', 'HURRY', 'CURRY', 'FURRY'],
  ['COAST', 'BOAST', 'ROAST', 'TOAST', 'BLAST', 'FEAST', 'BEAST', 'LEAST', 'YEAST', 'CHEST', 'CREST', 'GUEST', 'QUEST', 'WREST', 'FROST', 'GHOST'],
  ['GRACE', 'BRACE', 'CRACE', 'PLACE', 'TRACE', 'PEACE', 'GLADE', 'BLADE', 'GRADE', 'TRADE', 'SPADE', 'SHADE', 'GLARE', 'BLARE', 'FLARE', 'SCARE', 'SNARE', 'STARE', 'SPARE', 'SWARE'],
  ['GRASS', 'BRASS', 'CLASS', 'CRASS', 'GLASS', 'CROSS', 'DROSS', 'FLOSS', 'GLOSS', 'GROSS', 'DRESS', 'BLESS', 'CHESS', 'CRESS', 'PRESS', 'TRESS'],
  ['FLASH', 'CLASH', 'CRASH', 'GNASH', 'PLASH', 'SLASH', 'SMASH', 'STASH', 'TRASH', 'FLUSH', 'BLUSH', 'BRUSH', 'CRUSH', 'PLUSH', 'SLUSH'],
  ['PAINT', 'FAINT', 'SAINT', 'TAINT', 'POINT', 'JOINT', 'PRINT', 'FLINT', 'GLINT', 'STINT', 'QUINT', 'SHINE', 'BRINE', 'SWINE', 'TWINE', 'SPINE', 'THINE'],
  ['PRIME', 'CRIME', 'GRIME', 'SLIME', 'CHIME', 'THYME', 'PRIDE', 'BRIDE', 'CHIDE', 'GLIDE', 'SLIDE', 'SNIDE', 'ABIDE', 'GUIDE', 'PRICE', 'SLICE', 'SPICE', 'TWICE', 'VOICE', 'JUICE'],
  ['SHAPE', 'DRAPE', 'GRAPE', 'SCAPE', 'SCRAP', 'STRAP', 'SHARP', 'SHARK', 'SPARK', 'STARK', 'QUARK', 'STORK', 'STARK', 'SHALE', 'SCALE', 'STALE', 'SWALE'],
  ['SHOUT', 'SHOOT', 'SCOOT', 'SNOOT', 'SHORT', 'SHORE', 'SHORN', 'THORN', 'SCORN', 'SWORN', 'ACORN', 'ADORN', 'MOURN'],
  ['SKILL', 'CHILL', 'DRILL', 'FRILL', 'GRILL', 'KRILL', 'QUILL', 'SPILL', 'STILL', 'SWILL', 'TRILL', 'SKULL', 'SCULL', 'TRULL', 'SMALL', 'STALL', 'SWELL'],
  ['SLOPE', 'ELOPE', 'GROPE', 'SCOPE', 'TROPE', 'GLOVE', 'CLOVE', 'DROVE', 'GROVE', 'PROVE', 'SHOVE', 'STOVE', 'TROVE', 'ABOVE'],
  ['SMOKE', 'BROKE', 'CHOKE', 'CROAK', 'SPOKE', 'STOKE', 'BLOKE', 'EVOKE', 'PROKE', 'STROKE'.slice(0, 5)].filter((w) => w.length === 5),
  ['SOLID', 'VALID', 'TEPID', 'RAPID', 'VAPID', 'TIMID', 'HUMID', 'LIVID', 'VIVID', 'RIGID', 'LUCID', 'ACRID'],
  ['SPARK', 'SPARE', 'SPORE', 'SPORT', 'SPOUT', 'SNOUT', 'SCOUT', 'STOUT', 'TROUT', 'ABOUT', 'ABBOT', 'ALLOT', 'PILOT', 'PIVOT', 'ROBOT'],
  ['SPEND', 'BLEND', 'TREND', 'FIEND', 'AMEND', 'SCENT', 'SPENT', 'EVENT', 'AGENT', 'ADEPT', 'ADOPT', 'ADAPT'],
  ['SPLIT', 'SPILT', 'SPITE', 'SMITE', 'SUITE', 'QUITE', 'WRITE', 'WHITE', 'TRITE', 'ELITE', 'UNITE'],
  ['STAMP', 'SWAMP', 'SCAMP', 'CLAMP', 'CRAMP', 'TRAMP', 'CHUMP', 'CLUMP', 'CRUMP', 'PLUMP', 'SLUMP', 'STUMP', 'THUMP', 'TRUMP'],
  ['STERN', 'SPURN', 'CHURN', 'LEARN', 'YEARN', 'MOURN', 'COURT', 'COUNT', 'MOUNT', 'MONTH', 'MOUTH', 'SOUTH', 'YOUTH', 'COUCH', 'POUCH', 'TOUCH', 'VOUCH'],
  ['SUGAR', 'CIGAR', 'SOLAR', 'POLAR', 'MOLAR', 'LUNAR', 'SONAR', 'RADAR', 'CEDAR', 'PEDAL', 'MEDAL', 'METAL', 'PETAL', 'FATAL', 'NATAL', 'TOTAL', 'VITAL', 'VOCAL', 'LOCAL', 'FOCAL', 'MORAL', 'CORAL', 'RURAL', 'MURAL'],
  ['SWIRL', 'TWIRL', 'WHIRL', 'CHURL', 'PEARL', 'KNURL', 'CURLY', 'BURLY', 'SURLY', 'EARLY', 'DAILY', 'GAILY', 'HOLLY', 'JOLLY', 'FOLLY', 'DOLLY', 'MOLLY', 'FULLY', 'BULLY', 'GULLY', 'RALLY', 'SALLY', 'TALLY', 'BELLY', 'JELLY', 'TELLY', 'HILLY', 'SILLY', 'BILLY', 'CHILI', 'CHILL'],
  ['TASTE', 'BASTE', 'CASTE', 'HASTE', 'PASTE', 'WASTE', 'LATER', 'WATER', 'WATCH', 'BATCH', 'CATCH', 'HATCH', 'LATCH', 'MATCH', 'PATCH', 'DITCH', 'HITCH', 'PITCH', 'WITCH', 'NOTCH', 'BOTCH', 'SCOTCH'.slice(0, 5)].filter((w) => w.length === 5),
  ['THANK', 'BLANK', 'CLANK', 'CRANK', 'DRANK', 'FLANK', 'FRANK', 'PLANK', 'PRANK', 'SHANK', 'SPANK', 'STANK', 'CHUNK', 'CLUNK', 'DRUNK', 'FLUNK', 'PLUNK', 'SKUNK', 'SLUNK', 'SPUNK', 'STUNK', 'TRUNK'],
  ['TRUST', 'CRUST', 'GUSTO', 'ROUST', 'JOUST', 'COUST', 'BURST', 'CURST', 'DURST', 'FIRST', 'WORST', 'WRIST', 'WAIST', 'MOIST', 'HOIST', 'JOIST', 'FOIST', 'TWIST'],
  ['UNDER', 'ELDER', 'OLDER', 'ORDER', 'OTTER', 'OUTER', 'UTTER', 'AFTER', 'ALTER', 'ENTER', 'INTER', 'INNER', 'OWNER', 'UPPER', 'SUPER', 'TAPER', 'CAPER', 'VAPER', 'VIPER', 'HYPER', 'CYBER'],
  ['WORLD', 'WOULD', 'COULD', 'MOULD', 'SHOULD'.slice(0, 5)].filter((w) => w.length === 5),
  ['YACHT', 'YEAST', 'YIELD', 'FIELD', 'WIELD', 'CHILD', 'BUILD', 'GUILD', 'QUILT', 'GUILT', 'BUILT', 'STILT', 'SPILT', 'DRIFT', 'GRAFT', 'CRAFT', 'DRAFT', 'SHAFT', 'SHIFT', 'SWIFT', 'THEFT', 'CLEFT'],
];

// Clean, verify exact lengths, and strip accidental non-words
const EXCLUDED_NON_WORDS = new Set([
  'PARTI', 'TEAMY', 'GORYS', 'STORT', 'SORTA', 'CRACE', 'SWARE', 'PROKE', 'COUST', 'DURST',
  'VAPER', 'SKEEN', 'WEENY', 'CAMES', 'BRACK', 'SCOT', 'SHRIN', 'STROK', 'SHOUL', 'BRIS',
]);

function buildWordSet(groups: string[][], length: WordLength): Set<string> {
  const set = new Set<string>();
  for (const group of groups) {
    for (const raw of group) {
      const w = raw.trim().toUpperCase();
      if (w.length === length && /^[A-Z]+$/.test(w) && !EXCLUDED_NON_WORDS.has(w)) {
        set.add(w);
      }
    }
  }
  return set;
}

const WORD_SETS: Record<WordLength, Set<string>> = {
  3: buildWordSet(WORDS_3_GROUPS, 3),
  4: buildWordSet(WORDS_4_GROUPS, 4),
  5: buildWordSet(WORDS_5_GROUPS, 5),
};

const WORD_LISTS: Record<WordLength, string[]> = {
  3: Array.from(WORD_SETS[3]),
  4: Array.from(WORD_SETS[4]),
  5: Array.from(WORD_SETS[5]),
};

const ADJACENCY_CACHE: Partial<Record<WordLength, Map<string, string[]>>> = {};

function getAdjacency(length: WordLength): Map<string, string[]> {
  const cached = ADJACENCY_CACHE[length];
  if (cached) return cached;

  const words = WORD_LISTS[length];
  const buckets = new Map<string, string[]>();

  for (const word of words) {
    for (let i = 0; i < length; i++) {
      const pattern = `${word.slice(0, i)}_${word.slice(i + 1)}`;
      const list = buckets.get(pattern);
      if (list) list.push(word);
      else buckets.set(pattern, [word]);
    }
  }

  const adj = new Map<string, string[]>();
  for (const word of words) {
    const neighbors = new Set<string>();
    for (let i = 0; i < length; i++) {
      const pattern = `${word.slice(0, i)}_${word.slice(i + 1)}`;
      const matches = buckets.get(pattern);
      if (!matches) continue;
      for (const m of matches) {
        if (m !== word) neighbors.add(m);
      }
    }
    adj.set(word, Array.from(neighbors));
  }

  ADJACENCY_CACHE[length] = adj;
  return adj;
}

export function isValidDictionaryWord(word: string, length: WordLength): boolean {
  const clean = word.trim().toUpperCase();
  return clean.length === length && WORD_SETS[length].has(clean);
}

export function differsByOneLetter(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diffs = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      diffs++;
      if (diffs > 1) return false;
    }
  }
  return diffs === 1;
}

export function getChangedLetterIndex(prevWord: string, nextWord: string): number {
  if (prevWord.length !== nextWord.length) return -1;
  for (let i = 0; i < prevWord.length; i++) {
    if (prevWord[i] !== nextWord[i]) return i;
  }
  return -1;
}

export function findShortestPath(
  startRaw: string,
  targetRaw: string,
  length: WordLength
): string[] | null {
  const start = startRaw.trim().toUpperCase();
  const target = targetRaw.trim().toUpperCase();
  if (start === target) return [start];
  if (!WORD_SETS[length].has(start) || !WORD_SETS[length].has(target)) return null;

  const adj = getAdjacency(length);
  const queue: string[] = [start];
  const parent = new Map<string, string | null>([[start, null]]);

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const neighbors = adj.get(curr) || [];
    for (const next of neighbors) {
      if (parent.has(next)) continue;
      parent.set(next, curr);
      if (next === target) {
        const path: string[] = [];
        let node: string | null = target;
        while (node !== null) {
          path.push(node);
          node = parent.get(node) ?? null;
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

export function getLiveHint(
  currentWord: string,
  targetWord: string,
  length: WordLength
): WordLadderHint | null {
  const path = findShortestPath(currentWord, targetWord, length);
  if (!path || path.length < 2) return null;
  const nextWord = path[1];
  const changedIndex = getChangedLetterIndex(path[0], nextWord);
  return {
    nextWord,
    changedIndex,
    remainingSteps: path.length - 1,
  };
}

// Handpicked classic starting pairs (checked live via BFS against the dictionary)
const FEATURED_PAIRS: Record<WordLength, Array<[string, string]>> = {
  3: [
    ['CAT', 'DOG'],
    ['SUN', 'ICE'],
    ['HOT', 'ICE'],
    ['PIG', 'STY'],
    ['MAN', 'DOG'],
    ['DAY', 'WET'],
    ['RED', 'SKY'],
    ['HAT', 'BOX'],
    ['CUP', 'TEA'],
    ['DRY', 'WET'],
    ['FLY', 'BUG'],
    ['OWL', 'FOX'],
  ],
  4: [
    ['COLD', 'WARM'],
    ['HEAD', 'TAIL'],
    ['LEAD', 'GOLD'],
    ['LOVE', 'HATE'],
    ['DARK', 'MIND'],
    ['FIRE', 'WIND'],
    ['FISH', 'BIRD'],
    ['SHIP', 'BOAT'],
    ['RAIN', 'SNOW'],
    ['HAND', 'FOOT'],
    ['BOOK', 'PAGE'],
    ['MOON', 'STAR'],
    ['TIME', 'YEAR'],
    ['WOLF', 'LAMB'],
  ],
  5: [
    ['FLOUR', 'BREAD'],
    ['BLACK', 'WHITE'],
    ['SLEEP', 'DREAM'],
    ['HEART', 'BREAD'],
    ['HOUSE', 'GOOSE'],
    ['BRAIN', 'CHAIR'],
    ['STONE', 'SHARE'],
    ['PLANT', 'STATE'],
    ['CROWN', 'FROWN'],
    ['WATER', 'PAPER'],
    ['SMILE', 'SHAKE'],
    ['GREEN', 'BLACK'],
    ['CLOUD', 'CROWD'],
    ['STORM', 'CHARM'],
  ],
};

function loadSeenPairs(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSeenPair(length: WordLength, key: string): void {
  try {
    const all = loadSeenPairs();
    const list = Array.isArray(all[String(length)]) ? all[String(length)] : [];
    if (!list.includes(key)) {
      list.push(key);
      // Keep rolling history of last 80 puzzles per mode
      all[String(length)] = list.slice(-80);
      localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore storage errors
  }
}

function countMatchingLetters(a: string, b: string): number {
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) matches++;
  }
  return matches;
}

function pickRandom<T>(arr: T[]): T {
  const idx = Math.floor(Math.random() * arr.length);
  return arr[idx];
}

export function generateWordLadderPuzzle(
  length: WordLength,
  currentPairKey?: string
): WordLadderPuzzle {
  const seenMap = loadSeenPairs();
  const seen = new Set<string>(seenMap[String(length)] || []);
  if (currentPairKey) seen.add(currentPairKey);

  const minSteps = length === 3 ? 3 : 4;
  const maxSteps = length === 3 ? 5 : 6;

  // 1) Try an unseen featured classic pair first (40% of the time, or on very first puzzle)
  const featured = FEATURED_PAIRS[length]
    .map(([start, target]) => ({
      start,
      target,
      key: `${start}->${target}`,
      path: findShortestPath(start, target, length),
    }))
    .filter(
      (item): item is { start: string; target: string; key: string; path: string[] } =>
        item.path !== null &&
        item.path.length - 1 >= minSteps &&
        item.path.length - 1 <= maxSteps + 1 &&
        !seen.has(item.key)
    );

  if (featured.length > 0 && (seen.size === 0 || Math.random() < 0.45)) {
    const chosen = seen.size === 0 ? featured[0] : pickRandom(featured);
    saveSeenPair(length, chosen.key);
    return {
      length,
      startWord: chosen.start,
      targetWord: chosen.target,
      optimalPath: chosen.path,
    };
  }

  // 2) Dynamically generate a guaranteed-solvable pair via BFS distance search
  const adj = getAdjacency(length);
  const wordsWithNeighbors = WORD_LISTS[length].filter((w) => (adj.get(w)?.length ?? 0) >= 2);

  for (let attempt = 0; attempt < 60; attempt++) {
    const start = pickRandom(wordsWithNeighbors);
    const dist = new Map<string, number>([[start, 0]]);
    const parent = new Map<string, string | null>([[start, null]]);
    const queue: string[] = [start];
    const candidates: string[] = [];

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      const d = dist.get(curr)!;
      if (d >= maxSteps) continue;

      const neighbors = adj.get(curr) || [];
      for (const next of neighbors) {
        if (dist.has(next)) continue;
        const nd = d + 1;
        dist.set(next, nd);
        parent.set(next, curr);
        queue.push(next);

        if (nd >= minSteps && nd <= maxSteps) {
          const key = `${start}->${next}`;
          const maxOverlap = length === 3 ? 0 : 1;
          if (!seen.has(key) && countMatchingLetters(start, next) <= maxOverlap) {
            candidates.push(next);
          }
        }
      }
    }

    if (candidates.length > 0) {
      const target = pickRandom(candidates);
      const path: string[] = [];
      let node: string | null = target;
      while (node !== null) {
        path.push(node);
        node = parent.get(node) ?? null;
      }
      path.reverse();
      saveSeenPair(length, `${start}->${target}`);
      return {
        length,
        startWord: start,
        targetWord: target,
        optimalPath: path,
      };
    }
  }

  // Fallback guaranteed classic
  const fallbackPairs: Record<WordLength, [string, string]> = {
    3: ['CAT', 'DOG'],
    4: ['COLD', 'WARM'],
    5: ['FLOUR', 'BREAD'],
  };
  const [fbStart, fbTarget] = fallbackPairs[length];
  const fbPath = findShortestPath(fbStart, fbTarget, length) || [fbStart, fbTarget];
  return {
    length,
    startWord: fbStart,
    targetWord: fbTarget,
    optimalPath: fbPath,
  };
}
