import GeofenceEvent from '../models/GeofenceEvent.js';

// @desc    Get geofence & safety events for authenticated user
// @route   GET /api/geofence-events
// @access  Private
export const getGeofenceEvents = async (req, res, next) => {
  try {
    // Exclude any legacy demo/Kyoto entries from authenticated accounts
    const events = await GeofenceEvent.find({
      user: req.user._id,
      isSimulated: { $ne: true },
    })
      .sort({ occurredAt: -1, createdAt: -1 })
      .limit(200);

    res.status(200).json({
      success: true,
      count: events.length,
      events,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Record a geofence or safety event for authenticated user
// @route   POST /api/geofence-events
// @access  Private
export const createGeofenceEvent = async (req, res, next) => {
  try {
    const {
      placeId,
      placeName,
      category,
      hazardType,
      eventType,
      timestamp,
      radiusMeters,
      coords,
      note,
      deliveryStatus,
    } = req.body;

    if (!placeName || !eventType) {
      return res.status(400).json({
        success: false,
        message: 'placeName and eventType are required.',
      });
    }

    const event = await GeofenceEvent.create({
      user: req.user._id,
      placeId: placeId || '',
      placeName: String(placeName).trim(),
      category: category || 'Danger Zone',
      hazardType: hazardType || '',
      eventType,
      timestamp: timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      radiusMeters: parseInt(radiusMeters, 10) || 300,
      coords: Array.isArray(coords) && coords.length === 2 ? coords : undefined,
      note: note || '',
      deliveryStatus: deliveryStatus || '',
      // Authenticated sessions never inject simulated demo payloads
      isSimulated: false,
    });

    res.status(201).json({
      success: true,
      event,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Clear geofence & safety event history for authenticated user
// @route   DELETE /api/geofence-events
// @access  Private
export const clearGeofenceEvents = async (req, res, next) => {
  try {
    await GeofenceEvent.deleteMany({ user: req.user._id });

    res.status(200).json({
      success: true,
      message: 'Geofence event history cleared.',
    });
  } catch (error) {
    next(error);
  }
};
