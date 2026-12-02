const userService = require('../services/userService');
const { parsePositiveInt, getErrorStatus } = require('../lib/validation');

const getAll = async (req, res) => {
  try {
    const users = await userService.getAllUsers();
    return res.json({ success: true, data: users });
  } catch (error) {
    console.error('Get users error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch users.' });
  }
};

const getAssignees = async (req, res) => {
  try {
    const users = await userService.getAssignees();
    return res.json({ success: true, data: users });
  } catch (error) {
    console.error('Get assignees error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch assignees.' });
  }
};

const create = async (req, res) => {
  try {
    const user = await userService.createUser({
      ...req.body,
      actorId: req.user.id,
    });
    return res.status(201).json({ success: true, data: user });
  } catch (error) {
    console.error('Create user error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to create user.' });
  }
};

const update = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid user ID.' });

    const user = await userService.updateUser(id, {
      ...req.body,
      actorId: req.user.id,
    });
    return res.json({ success: true, data: user });
  } catch (error) {
    console.error('Update user error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to update user.' });
  }
};

const updateStatus = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid user ID.' });

    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, error: 'isActive boolean is required.' });
    }

    const user = await userService.toggleUserStatus(id, isActive, req.user.id);
    return res.json({ success: true, data: user });
  } catch (error) {
    console.error('Update user status error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to update user status.' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ success: false, error: 'Invalid user ID.' });

    const result = await userService.resetUserPassword(id, req.body.password, req.user.id);
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('Reset password error:', error);
    return res
      .status(getErrorStatus(error, 400))
      .json({ success: false, error: error.message || 'Failed to reset password.' });
  }
};

module.exports = { getAll, getAssignees, create, update, updateStatus, resetPassword };

