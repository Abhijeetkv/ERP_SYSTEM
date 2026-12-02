const prisma = require('../lib/prisma');
const auditService = require('../services/auditService');
const { parsePositiveInt } = require('../lib/validation');

/**
 * GET /api/vendors
 */
const getAll = async (req, res) => {
  try {
    const vendors = await prisma.vendor.findMany({
      include: { products: true },
      orderBy: { name: 'asc' },
    });
    return res.json({ success: true, data: vendors });
  } catch (error) {
    console.error('Get vendors error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch vendors.' });
  }
};

/**
 * GET /api/vendors/:id
 */
const getById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid vendor ID.' });
    }

    const vendor = await prisma.vendor.findUnique({
      where: { id },
      include: { products: true, purchaseOrders: true },
    });

    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found.' });
    }

    return res.json({ success: true, data: vendor });
  } catch (error) {
    console.error('Get vendor error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch vendor.' });
  }
};

/**
 * POST /api/vendors
 */
const create = async (req, res) => {
  try {
    const { name, contact, email, phone, address, gstNumber, companyRegNo } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Vendor name is required.' });
    }

    const vendor = await prisma.vendor.create({
      data: {
        name: String(name).trim(),
        contact: contact ? String(contact).trim() : null,
        email: email ? String(email).trim() : null,
        phone: phone ? String(phone).trim() : null,
        address: address ? String(address).trim() : null,
        gstNumber: gstNumber ? String(gstNumber).trim() : null,
        companyRegNo: companyRegNo ? String(companyRegNo).trim() : null,
      },
      include: { products: true },
    });

    await auditService.createAuditLog({
      module: 'VENDOR',
      action: 'CREATE',
      referenceId: vendor.id,
      changedById: req.user.id,
      afterData: vendor,
    });

    return res.status(201).json({ success: true, data: vendor });
  } catch (error) {
    console.error('Create vendor error:', error);
    return res.status(500).json({ success: false, error: 'Failed to create vendor.' });
  }
};

/**
 * PUT /api/vendors/:id
 */
const update = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid vendor ID.' });
    }

    const existing = await prisma.vendor.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Vendor not found.' });
    }

    const { name, contact, email, phone, address, gstNumber, companyRegNo } = req.body;
    const updateData = {};
    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({ success: false, error: 'Vendor name cannot be empty.' });
      }
      updateData.name = String(name).trim();
    }
    if (contact !== undefined) updateData.contact = contact ? String(contact).trim() : null;
    if (email !== undefined) updateData.email = email ? String(email).trim() : null;
    if (phone !== undefined) updateData.phone = phone ? String(phone).trim() : null;
    if (address !== undefined) updateData.address = address ? String(address).trim() : null;
    if (gstNumber !== undefined) updateData.gstNumber = gstNumber ? String(gstNumber).trim() : null;
    if (companyRegNo !== undefined) updateData.companyRegNo = companyRegNo ? String(companyRegNo).trim() : null;

    const vendor = await prisma.vendor.update({
      where: { id },
      data: updateData,
      include: { products: true },
    });

    await auditService.createAuditLog({
      module: 'VENDOR',
      action: 'UPDATE',
      referenceId: id,
      changedById: req.user.id,
      beforeData: existing,
      afterData: updateData,
    });

    return res.json({ success: true, data: vendor });
  } catch (error) {
    console.error('Update vendor error:', error);
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, error: 'Vendor not found.' });
    }
    return res.status(500).json({ success: false, error: 'Failed to update vendor.' });
  }
};

/**
 * DELETE /api/vendors/:id
 */
const deleteVendor = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, error: 'Invalid vendor ID.' });
    }

    const existing = await prisma.vendor.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Vendor not found.' });
    }

    await prisma.vendor.delete({
      where: { id },
    });

    await auditService.createAuditLog({
      module: 'VENDOR',
      action: 'DELETE',
      referenceId: id,
      changedById: req.user.id,
      beforeData: existing,
    });

    return res.json({ success: true, data: { message: 'Vendor deleted successfully.' } });
  } catch (error) {
    console.error('Delete vendor error:', error);
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, error: 'Vendor not found.' });
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ success: false, error: 'Cannot delete vendor because it has linked purchase orders.' });
    }
    return res.status(500).json({ success: false, error: 'Failed to delete vendor.' });
  }
};

module.exports = { getAll, getById, create, update, delete: deleteVendor };
