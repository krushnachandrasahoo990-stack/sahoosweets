const OutletManager = require('../services/OutletManager');

async function listOutlets(req, res) {
  try {
    const { q = '' } = req.query;
    const outlets = await OutletManager.getAllOutlets(q);
    const defaultOutlet = await OutletManager.getDefaultOutlet();
    return res.json({
      success: true,
      outlets,
      defaultOutlet,
      autoSelectSingle: outlets.length === 1
    });
  } catch (err) {
    console.error('[List Outlets Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to load outlets.' });
  }
}

async function createOutlet(req, res) {
  try {
    const result = await OutletManager.createOutlet(req.body || {});
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }
    return res.status(201).json({
      success: true,
      outlet: result.outlet,
      message: `Branch "${result.outlet.name}" added successfully!`
    });
  } catch (err) {
    console.error('[Create Outlet Error]:', err);
    return res.status(500).json({ success: false, message: 'Failed to create outlet.' });
  }
}

module.exports = {
  listOutlets,
  createOutlet
};
