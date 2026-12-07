const api=require('../../utils/api'),m=require('../../utils/model');
Page({
 data:{user:null,error:'',binding:null,bindingError:'',busy:false,password:''},
 onShow(){this.refresh();},onPullDownRefresh(){this.refresh().finally(()=>wx.stopPullDownRefresh());},
 async refresh(){try{const user=await api.user();this.setData({user,initial:user.name.slice(0,1),roleLabel:m.roles[user.role],departmentLabel:m.departments[user.departmentId]||'中心协作',isInternal:m.internal(user),error:''});try{this.setData({binding:await api.request('/auth/wechat'),bindingError:''});}catch(e){this.setData({binding:null,bindingError:api.errorText(e)});}}catch(e){api.fail(this,e);}},
 password(e){this.setData({password:e.detail.value});},
 async bind(e){if(this.data.busy)return;this.setData({busy:true,error:''});try{await api.request('/auth/wechat/'+(e.currentTarget.dataset.unbind?'unbind':'bind'),'POST',{password:this.data.password});this.setData({password:''});await this.refresh();wx.showToast({title:'已更新微信关联'});}catch(e){this.setData({error:api.errorText(e)});}finally{this.setData({busy:false});}},
 open(e){wx.navigateTo({url:e.currentTarget.dataset.url});},web(){api.web();},
 async logout(){try{await api.request('/auth/logout','POST',{});}catch{}api.clearSession();this.setData({user:null,password:''});wx.reLaunch({url:'/pages/login/login'});}
});
