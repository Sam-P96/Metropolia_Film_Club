const mongoose = require("mongoose");
const CatflixPet = require("../../models/catflixPetModel");
const CatflixGiftDay = require("../../models/catflixGiftDayModel");
const User = require("../../models/userModel");
const { WalletError, changeWallet, playDay } = require("../wallet");
const { noteCatflixGift } = require("../notify");
const { caughtUp, friendIdsOf } = require("./pets");
const { CATFLIX } = require("../../../shared/catflix/rules.js");

// A friend's cat that loves you (shared/catflix/rules.js friendGift): once a
// play day, from 12:00 Helsinki, every cat rolls its chance for each friend
// of its owner (members who follow each other) whose love meter on it is
// high enough, love that only grows by caring for it on Play Dates. A cat
// that brings a gift gives that friend a share of its owner's PP, as P-PP.
// The gift is new points: nothing is taken from the owner. The friend hears
// about it, with a receipt on their wallet.

const RULES = CATFLIX.friendGift;

// One gift: the share of the owner's PP as it is right now, given to the
// friend as P-PP, and the owner's wallet left alone. Resolves to the
// amount, or 0 (the owner's PP too little for a share, or the friend gone).
async function gift(pet, ownerId, friendId) {
    const owner = await User.findById(ownerId).select("wallet").lean();
    const amount = Math.floor(Math.max(0, owner?.wallet?.pp ?? 0) * RULES.share);
    if (amount <= 0) return 0;
    try {
        await changeWallet(friendId, () => ({ ppp: amount }), { reason: "catflixGift", other: ownerId });
    } catch (error) {
        if (error instanceof WalletError) return 0;
        throw error;
    }
    await noteCatflixGift({ ownerId, friendId, pet, amount }).catch((error) => console.error("Catflix couldn't send a cat's gift:", error.message));
    return amount;
}

// The day's round, if it hasn't been done yet this play day (the first
// call after 12:00 does it; the rest find it done). `random()`: 0 to 1
// (tests pass their own). Resolves to how many cats brought a gift.
async function giftRound({ now = new Date(), random = Math.random } = {}) {
    try {
        await CatflixGiftDay.create({ _id: playDay(now), at: now });
    } catch (error) {
        if (error.code === 11000) return 0; // done today
        throw error;
    }
    const loved = await CatflixPet.find({ loveBy: { $exists: true, $ne: {} } }).lean();
    let count = 0;
    for (const stored of loved) {
        // As the cat is now: love fades while it's unhappy.
        const pet = { ...stored, ...(caughtUp(stored, now) ?? {}) };
        const love = pet.loveBy instanceof Map ? [...pet.loveBy] : Object.entries(pet.loveBy ?? {});
        const fans = love.filter(([id, value]) => value >= RULES.loveAtLeast && id !== String(pet.owner) && mongoose.isValidObjectId(id));
        if (!fans.length) continue;
        const friends = new Set((await friendIdsOf(pet.owner)).map(String));
        for (const [friendId] of fans) {
            if (!friends.has(friendId) || random() >= RULES.chance) continue;
            if ((await gift(pet, pet.owner, new mongoose.Types.ObjectId(friendId))) > 0) count += 1;
        }
    }
    return count;
}

module.exports = { giftRound };
