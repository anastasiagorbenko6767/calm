// Flags, keycaps, skin tones and joined family emoji can span several code points.
const emoji=/^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3|\uFE0F|\u200D|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}]|\s)+$/u;
export const isEmojiText=value=>typeof value==="string"&&emoji.test(value)&&/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u20E3]/u.test(value);
