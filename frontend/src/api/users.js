import api from './axios';

export const getUsers = () => api.get('/users');
export const getAssignees = () => api.get('/users/assignees');
export const createUser = (data) => api.post('/users', data);
export const updateUser = (id, data) => api.put(`/users/${id}`, data);
export const updateUserStatus = (id, isActive) => api.patch(`/users/${id}/status`, { isActive });
export const resetUserPassword = (id, password) => api.post(`/users/${id}/reset-password`, { password });

