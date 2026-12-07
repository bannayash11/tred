import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  plans: [],
  loading: false
};

export const contentSlice = createSlice({
  name: 'content',
  initialState,
  reducers: {
    setPlans: (state, action) => {
      state.plans = action.payload;
    }
  }
});

export const { setPlans } = contentSlice.actions;
export default contentSlice.reducer;
