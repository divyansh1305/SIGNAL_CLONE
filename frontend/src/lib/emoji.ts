// Emoji data for the reaction bar and the emoji picker (Signal's category order).

/** The six default quick reactions in Signal. */
export const QUICK_REACTIONS = ["❤️", "👍", "👎", "😂", "😮", "😢"];

type Category = { name: string; emoji: string[]; keywords?: Record<string, string> };

/** Builds a category from "emoji:keywords" pairs so the picker can be searched. */
function cat(name: string, data: string): Category {
  const emoji: string[] = [];
  const keywords: Record<string, string> = {};
  for (const item of data.trim().split(/\s+/)) {
    const [e, k = ""] = item.split(":");
    emoji.push(e);
    keywords[e] = k.replace(/_/g, " ");
  }
  return { name, emoji, keywords };
}

export const EMOJI_CATEGORIES: Category[] = [
  cat(
    "Smileys & People",
    `😀:grinning 😃:smiley 😄:smile 😁:grin 😆:laughing 😅:sweat_smile 🤣:rofl 😂:joy_laugh 🙂:slight_smile 🙃:upside_down 🫠:melting 😉:wink 😊:blush 😇:innocent_halo 🥰:love_hearts 😍:heart_eyes 🤩:star_struck 😘:kiss 😗:kissing 😚:kissing_closed 😙:kissing_smile 🥲:smile_tear 😋:yum 😛:tongue 😜:wink_tongue 🤪:zany 😝:squint_tongue 🤑:money 🤗:hug 🤭:giggle 🫢:gasp 🤫:shush 🤔:thinking 🫡:salute 🤐:zip 🤨:raised_eyebrow 😐:neutral 😑:expressionless 😶:no_mouth 😏:smirk 😒:unamused 🙄:eye_roll 😬:grimace 😌:relieved 😔:pensive 😪:sleepy 🤤:drool 😴:sleeping 😷:mask 🤒:sick 🤕:hurt 🤢:nauseated 🤮:vomit 🥵:hot 🥶:cold 🥴:woozy 😵:dizzy 🤯:mind_blown 🤠:cowboy 🥳:party 🥸:disguise 😎:cool_sunglasses 🤓:nerd 🧐:monocle 😕:confused 😟:worried 🙁:frown 😮:open_mouth_wow 😯:hushed 😲:astonished 😳:flushed 🥺:pleading 🥹:holding_tears 😦:frowning 😧:anguished 😨:fearful 😰:anxious 😥:sad_relieved 😢:cry 😭:sob 😱:scream 😖:confounded 😣:persevere 😞:disappointed 😓:sweat 😩:weary 😫:tired 🥱:yawn 😤:triumph 😡:pout_angry 😠:angry 🤬:cursing 👋:wave 🤚:raised_back 🖐️:hand 🫶:heart_hands ✋:raised_hand 👌:ok 🤌:pinched 🤏:pinch ✌️:victory_peace 🤞:crossed_fingers 🤟:love_you 🤘:rock 🤙:call_me 👈:left 👉:right 👆:up 👇:down 👍:thumbs_up_like 👎:thumbs_down_dislike ✊:fist 👊:punch 👏:clap 🙌:raised_hands 👐:open_hands 🤝:handshake 🙏:pray_thanks 💪:muscle 🧠:brain 👀:eyes 👶:baby 🧑:person 👩:woman 👨:man 🧑‍💻:technologist 🧑‍🎓:student`,
  ),
  cat(
    "Animals & Nature",
    `🐶:dog 🐱:cat 🐭:mouse 🐹:hamster 🐰:rabbit 🦊:fox 🐻:bear 🐼:panda 🐨:koala 🐯:tiger 🦁:lion 🐮:cow 🐷:pig 🐸:frog 🐵:monkey 🐔:chicken 🐧:penguin 🐦:bird 🦆:duck 🦉:owl 🐝:bee 🦋:butterfly 🐢:turtle 🐍:snake 🐙:octopus 🐬:dolphin 🐳:whale 🌸:blossom 🌹:rose 🌻:sunflower 🌼:flower 🌲:tree 🌴:palm 🍀:clover 🍁:leaf 🌍:earth 🌙:moon ☀️:sun ⛅:cloud 🌧️:rain ❄️:snow 🌈:rainbow 🔥:fire 🌊:wave_water`,
  ),
  cat(
    "Food & Drink",
    `🍎:apple 🍌:banana 🍉:watermelon 🍇:grapes 🍓:strawberry 🥭:mango 🍍:pineapple 🥑:avocado 🍕:pizza 🍔:burger 🍟:fries 🌮:taco 🍜:noodles 🍛:curry 🍣:sushi 🍪:cookie 🍩:donut 🍰:cake 🎂:birthday_cake 🍫:chocolate 🍿:popcorn ☕:coffee 🍵:tea 🧃:juice 🍺:beer 🥂:cheers`,
  ),
  cat(
    "Activities",
    `⚽:soccer 🏏:cricket 🏀:basketball 🎾:tennis 🏸:badminton 🎮:game 🎧:headphones 🎵:music 🎬:movie 📚:books 🎉:tada_party 🎊:confetti 🎈:balloon 🎁:gift 🏆:trophy 🥇:medal 🏕️:camping 🧗:climbing`,
  ),
  cat(
    "Travel & Places",
    `✈️:plane 🚗:car 🚲:bike 🚆:train 🚀:rocket 🏔️:mountain 🏖️:beach 🏠:house 🏫:school 🏢:office 🗺️:map 🌆:city`,
  ),
  cat(
    "Objects",
    `💡:idea_bulb 📌:pin 📎:paperclip ✏️:pencil 📅:calendar ⏰:alarm ⌛:hourglass 🔒:lock 🔑:key 💻:laptop 📱:phone 🔔:bell 📷:camera 💰:money_bag`,
  ),
  cat(
    "Symbols",
    `❤️:heart_love 🧡:orange_heart 💛:yellow_heart 💚:green_heart 💙:blue_heart 💜:purple_heart 🖤:black_heart 🤍:white_heart 💔:broken_heart 💯:hundred ✅:check ❌:cross ⭐:star 🌟:glowing_star ✨:sparkles ⚡:zap 💥:boom ‼️:exclamation ❓:question`,
  ),
  cat(
    "Flags",
    `🏁:checkered 🚩:red_flag 🏳️:white_flag 🏴:black_flag 🇮🇳:india 🇺🇸:usa 🇬🇧:uk 🇯🇵:japan 🇩🇪:germany 🇫🇷:france`,
  ),
];

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u;

/** Signal renders messages that are only 1–3 emoji in a large font. */
export function isJumbo(text: string): boolean {
  const t = text.trim();
  if (!t || !EMOJI_ONLY.test(t) || /\d/.test(t)) return false;
  const count = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(t.replace(/\s/g, ""))].length;
  return count <= 3;
}
