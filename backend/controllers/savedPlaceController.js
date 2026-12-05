import SavedPlace from '../models/SavedPlace.js';

// @desc    Get all saved places for authenticated user
// @route   GET /api/saved-places
// @access  Private
export const getSavedPlaces = async (req, res, next) => {
  try {
    const filter = { user: req.user._id };
    if (req.query.placeType === 'saved_place' || req.query.placeType === 'safe_zone') {
      filter.placeType = req.query.placeType;
    }

    const places = await SavedPlace.find(filter).sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      count: places.length,
      places,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new saved place / safe zone (with duplicate guard)
// @route   POST /api/saved-places
// @access  Private
export const createSavedPlace = async (req, res, next) => {
  try {
    let {
      name,
      category,
      placeType,
      source,
      externalId,
      tripId,
      tripTitle,
      isSafeZone,
      city,
      country,
      address,
      rating,
      hours,
      tags,
      notes,
      radiusMeters,
      lat,
      lng,
      coords,
      imageUrl,
      isMustVisit,
    } = req.body;

    if ((lat === undefined || lng === undefined) && Array.isArray(coords) && coords.length === 2) {
      lat = coords[0];
      lng = coords[1];
    }

    const parsedLat = parseFloat(lat);
    const parsedLng = parseFloat(lng);

    if (!name || isNaN(parsedLat) || isNaN(parsedLng)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide place name, latitude, and longitude.',
      });
    }

    const resolvedPlaceType =
      placeType === 'safe_zone' || isSafeZone === true ? 'safe_zone' : 'saved_place';
    const cleanName = String(name).trim();

    // Prevent duplicate bookmarks for the same user & place within same collection type
    const existingPlaces = await SavedPlace.find({
      user: req.user._id,
      placeType: resolvedPlaceType,
    });

    const isDup = existingPlaces.some((p) => {
      if (externalId && p.externalId && p.externalId === String(externalId)) return true;
      const sameName = p.name.trim().toLowerCase() === cleanName.toLowerCase();
      const closeCoords =
        Math.abs((p.lat || 0) - parsedLat) < 0.001 &&
        Math.abs((p.lng || 0) - parsedLng) < 0.001;
      return sameName && closeCoords;
    });

    if (isDup) {
      return res.status(409).json({
        success: false,
        message: `"${cleanName}" is already saved in your collection.`,
      });
    }

    const place = await SavedPlace.create({
      user: req.user._id,
      name: cleanName,
      category: category || (resolvedPlaceType === 'safe_zone' ? 'Checkpoint' : 'Tourist Attraction'),
      placeType: resolvedPlaceType,
      source: source || 'manual',
      externalId: externalId ? String(externalId) : '',
      tripId: tripId ? String(tripId) : '',
      tripTitle: tripTitle ? String(tripTitle) : '',
      isSafeZone: resolvedPlaceType === 'safe_zone',
      city: city || '',
      country: country || 'India',
      address: address || '',
      rating: parseFloat(rating) || 4.5,
      hours: hours || 'Standard Hours',
      tags: Array.isArray(tags)
        ? tags
        : typeof tags === 'string'
        ? tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      notes: notes || '',
      radiusMeters: parseInt(radiusMeters, 10) || 250,
      lat: parsedLat,
      lng: parsedLng,
      imageUrl:
        imageUrl ||
        'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=600&q=80',
      isMustVisit: isMustVisit === true,
    });

    res.status(201).json({
      success: true,
      message: 'Saved place created successfully.',
      place,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update saved place by ID
// @route   PUT /api/saved-places/:id
// @access  Private
export const updateSavedPlace = async (req, res, next) => {
  try {
    const place = await SavedPlace.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!place) {
      return res.status(404).json({
        success: false,
        message: 'Saved place not found or unauthorized to edit.',
      });
    }

    const {
      name,
      category,
      placeType,
      source,
      tripId,
      tripTitle,
      isSafeZone,
      city,
      country,
      address,
      rating,
      hours,
      tags,
      notes,
      radiusMeters,
      lat,
      lng,
      coords,
      imageUrl,
      isMustVisit,
    } = req.body;

    if (name) place.name = name.trim();
    if (category) place.category = category;
    if (placeType === 'saved_place' || placeType === 'safe_zone') place.placeType = placeType;
    if (source !== undefined) place.source = source;
    if (tripId !== undefined) place.tripId = String(tripId);
    if (tripTitle !== undefined) place.tripTitle = String(tripTitle);
    if (isSafeZone !== undefined) place.isSafeZone = Boolean(isSafeZone);
    if (city !== undefined) place.city = city;
    if (country !== undefined) place.country = country;
    if (address !== undefined) place.address = address;
    if (rating !== undefined) place.rating = parseFloat(rating) || place.rating;
    if (hours !== undefined) place.hours = hours;
    if (notes !== undefined) place.notes = notes;
    if (radiusMeters !== undefined) place.radiusMeters = parseInt(radiusMeters, 10) || place.radiusMeters;
    if (imageUrl) place.imageUrl = imageUrl;
    if (isMustVisit !== undefined) place.isMustVisit = Boolean(isMustVisit);

    if (lat !== undefined) place.lat = parseFloat(lat);
    if (lng !== undefined) place.lng = parseFloat(lng);
    if (Array.isArray(coords) && coords.length === 2) {
      place.lat = parseFloat(coords[0]);
      place.lng = parseFloat(coords[1]);
    }

    if (tags !== undefined) {
      place.tags = Array.isArray(tags)
        ? tags
        : typeof tags === 'string'
        ? tags.split(',').map((t) => t.trim()).filter(Boolean)
        : place.tags;
    }

    await place.save();

    res.status(200).json({
      success: true,
      message: 'Saved place updated successfully.',
      place,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete saved place by ID
// @route   DELETE /api/saved-places/:id
// @access  Private
export const deleteSavedPlace = async (req, res, next) => {
  try {
    const place = await SavedPlace.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!place) {
      return res.status(404).json({
        success: false,
        message: 'Saved place not found or unauthorized to delete.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Saved place deleted successfully.',
      id: req.params.id,
    });
  } catch (error) {
    next(error);
  }
};

