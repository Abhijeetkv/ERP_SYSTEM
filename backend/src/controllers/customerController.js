const customerService = require('../services/customerService');
const { parsePositiveInt, getErrorStatus } = require('../lib/validation');

const getAll = async (req, res) => {
  try {
    const customers = await customerService.getAllCustomers();
    return res.json({ success: true, data: customers });
  } catch (error) {
    console.error('Get customers error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch customers.' });
  }
};

const getById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid customer ID.' });

    const customer = await customerService.getCustomerById(id);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found.' });

    return res.json({ success: true, data: customer });
  } catch (error) {
    console.error('Get customer error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch customer.' });
  }
};

const create = async (req, res) => {
  try {
    const customer = await customerService.createCustomer({
      ...req.body,
      userId: req.user.id,
    });
    return res.status(201).json({ success: true, data: customer });
  } catch (error) {
    console.error('Create customer error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to create customer.' });
  }
};

const update = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid customer ID.' });

    const customer = await customerService.updateCustomer(id, {
      ...req.body,
      userId: req.user.id,
    });
    return res.json({ success: true, data: customer });
  } catch (error) {
    console.error('Update customer error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to update customer.' });
  }
};

const deleteCustomer = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid customer ID.' });

    const result = await customerService.deleteCustomer(id, req.user.id);
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('Delete customer error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to delete customer.' });
  }
};

module.exports = { getAll, getById, create, update, delete: deleteCustomer };

