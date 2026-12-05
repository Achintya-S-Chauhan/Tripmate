import express from 'express';
import {
  discoverTransportOptions,
  searchRealAccommodations,
  searchRealPlaces,
} from '../services/transportProvider.js';

const router = express.Router();

// @desc    Discover transport options between two locations
// @route   GET /api/transport/discover
// @access  Public (or protected if token present)
router.get('/discover', async (req, res, next) => {
  try {
    const { origin, destination, originLat, originLng, destLat, destLng, date, mode } = req.query;

    if (!origin || !destination) {
      return res.status(400).json({
        success: false,
        message: 'Origin and destination are required.',
      });
    }

    const originCoords = originLat && originLng ? [parseFloat(originLat), parseFloat(originLng)] : null;
    const destCoords = destLat && destLng ? [parseFloat(destLat), parseFloat(destLng)] : null;

    const results = await discoverTransportOptions({
      origin,
      destination,
      originCoords,
      destCoords,
      travelDate: date,
      requestedMode: mode || 'all',
    });

    res.status(200).json({
      success: true,
      results,
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Search real accommodations around destination
// @route   GET /api/transport/stays
// @access  Public
router.get('/stays', async (req, res, next) => {
  try {
    const { destination, lat, lng, limit } = req.query;

    const coords = lat && lng ? [parseFloat(lat), parseFloat(lng)] : null;
    const stays = await searchRealAccommodations({
      destination,
      coords,
      limit: parseInt(limit, 10) || 8,
    });

    res.status(200).json({
      success: true,
      count: stays.length,
      stays,
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Discover real places via OpenStreetMap around a city or coordinates
// @route   GET /api/transport/places
// @access  Public
router.get('/places', async (req, res, next) => {
  try {
    const { destination, category, lat, lng, limit } = req.query;
    const coords = lat && lng ? [parseFloat(lat), parseFloat(lng)] : null;

    if (!destination && !coords) {
      return res.status(400).json({
        success: false,
        message: 'Destination name or coordinates are required to discover places.',
      });
    }

    const discovery = await searchRealPlaces({
      destination: destination || '',
      category: category || 'all',
      coords,
      limit: Math.min(30, Math.max(4, parseInt(limit, 10) || 18)),
    });

    const places = Array.isArray(discovery) ? discovery : discovery.places || [];
    const anchor = Array.isArray(discovery) ? null : discovery.anchor || null;

    res.status(200).json({
      success: true,
      count: places.length,
      source: 'OpenStreetMap Nominatim',
      anchor,
      effectiveCategory: discovery.effectiveCategory || category || 'all',
      places,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
