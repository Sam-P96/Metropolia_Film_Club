const CatflixPet = require("../../models/catflixPetModel");
const CatflixPlayer = require("../../models/catflixPlayerModel");
const PetForm = require("../../models/petFormModel");
const { CatflixError } = require("./pets");

// The All Spell Cards page (frontend/src/pages/AllCats.jsx): every spell
// card (registered form) there is, how popular each one is, and which ones
// a member has. Popularity is a point for every member who's favourited it
// and every pet wearing it right now: 2 pets in it and 3 favourites is 5.
// The looks themselves come from GET /forms.

// For `userId`: { popularity: { formId: { favourites, worn } }, favourites:
// [the ids they've favourited], cards: { formId: how many they have },
// wearing: their pet's skin, or null }.
async function collectionFor(userId) {
    const [favourited, worn, player, pet] = await Promise.all([
        CatflixPlayer.aggregate([{ $unwind: "$favourites" }, { $group: { _id: "$favourites", n: { $sum: 1 } } }]),
        CatflixPet.aggregate([{ $group: { _id: "$skinId", n: { $sum: 1 } } }]),
        CatflixPlayer.findOne({ user: userId }).select("favourites cards").lean(),
        CatflixPet.findOne({ owner: userId }).select("skinId").lean(),
    ]);
    const popularity = {};
    const at = (id) => (popularity[id] ??= { favourites: 0, worn: 0 });
    for (const { _id, n } of favourited) if (_id) at(_id).favourites = n;
    for (const { _id, n } of worn) if (_id) at(_id).worn = n;
    const cards = Object.fromEntries(Object.entries(player?.cards ?? {}).filter(([, count]) => count > 0));
    return { popularity, favourites: player?.favourites ?? [], cards, wearing: pet?.skinId ?? null };
}

// Favourites spell card `formId` for them (`on`), or takes it back.
// Resolves to collectionFor.
async function setFavourite(userId, formId, on) {
    if (typeof formId !== "string" || !formId || !(await PetForm.exists({ _id: formId }))) throw new CatflixError("That spell card doesn't exist.", 404);
    await CatflixPlayer.updateOne(
        { user: userId },
        on ? { $addToSet: { favourites: formId } } : { $pull: { favourites: formId } },
        { upsert: true, setDefaultsOnInsert: true }
    );
    return collectionFor(userId);
}

module.exports = { collectionFor, setFavourite };
