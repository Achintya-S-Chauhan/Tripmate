import DangerZone from '../models/DangerZone.js';

// @desc    Get all danger zones for authenticated user
// @route   GET /api/danger-zones
// @access  Private
export const getDangerZones = async (req, res, next) => {
  try {
    const dangerZones = await DangerZone.find({ user: req.user._id }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      count: dangerZones.length,
      dangerZones,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a danger zone for authenticated user
// @route   POST /api/danger-zones
// @access  Private
export const createDangerZone = async (req, res, next) => {
  try {
    let { name, hazardType, lat, lng, coords, radiusMeters, isActive, notes } = req.body;

    if ((lat === undefined || lng === undefined) && Array.isArray(coords) && coords.length === 2) {
      lat = coords[0];
      lng = coords[1];
    }

    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    if (!name || isNaN(latNum) || latNum < -90 || latNum > 90 || isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid danger zone name and latitude/longitude coordinates.',
      });
    }

    const dangerZone = await DangerZone.create({
      user: req.user._id,
      name: name.trim(),
      hazardType: hazardType?.trim() || 'General Hazard',
      lat: latNum,
      lng: lngNum,
      radiusMeters: parseInt(radiusMeters, 10) || 300,
      isActive: isActive !== false,
      notes: notes?.trim() || '',
    });

    res.status(201).json({
      success: true,
      message: 'Danger zone created successfully.',
      dangerZone,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a danger zone owned by authenticated user
// @route   PUT /api/danger-zones/:id
// @access  Private
export const updateDangerZone = async (req, res, next) => {
  try {
    const zone = await DangerZone.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!zone) {
      return res.status(404).json({
        success: false,
        message: 'Danger zone not found or unauthorized to edit.',
      });
    }

    const { name, hazardType, lat, lng, coords, radiusMeters, isActive, notes } = req.body;
    if (name !== undefined) zone.name = String(name).trim();
    if (hazardType !== undefined) zone.hazardType = String(hazardType).trim();
    if (radiusMeters !== undefined) zone.radiusMeters = parseInt(radiusMeters, 10) || zone.radiusMeters;
    if (isActive !== undefined) zone.isActive = Boolean(isActive);
    if (notes !== undefined) zone.notes = String(notes).trim();

    if (lat !== undefined) zone.lat = parseFloat(lat);
    if (lng !== undefined) zone.lng = parseFloat(lng);
    if (Array.isArray(coords) && coords.length === 2) {
      zone.lat = parseFloat(coords[0]);
      zone.lng = parseFloat(coords[1]);
    }

    await zone.save();

    res.status(200).json({
      success: true,
      message: 'Danger zone updated successfully.',
      dangerZone: zone,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a danger zone owned by authenticated user
// @route   DELETE /api/danger-zones/:id
// @access  Private
export const deleteDangerZone = async (req, res, next) => {
  try {
    const zone = await DangerZone.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!zone) {
      return res.status(404).json({
        success: false,
        message: 'Danger zone not found or unauthorized to delete.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Danger zone deleted successfully.',
      id: req.params.id,
    });
  } catch (error) {
    next(error);
  }
};
