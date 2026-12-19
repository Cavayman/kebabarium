import type { Routes } from '@angular/router';
import { NotFoundPage } from './pages/not-found/not-found.page';
import { PrivacyPage } from './pages/privacy/privacy.page';
import { PlacePage } from './pages/place/place.page';
import { adminGuard, authGuard } from './auth/guards';

export const routes: Routes = [
  {path:'r/:slug',loadComponent:()=>import('./groups/groups.page').then(m=>m.GroupsPage),title:'Кебабаріум · Кімната'},
  {path:'cut',loadComponent:()=>import('./groups/cut.page').then(m=>m.CutPage),title:'Cut Kebab · Кебабаріум'},
  { path: '', pathMatch: 'full', redirectTo: 'lviv' },
  { path: 'privacy', component: PrivacyPage, title: 'Кебабаріум · Privacy' },
  { path: 'groups', loadComponent: () => import('./groups/groups.page').then(m=>m.GroupsPage), title:'Кебабаріум · Групи' },
  { path: 'admin/groups', canMatch:[adminGuard], data:{moderate:true}, loadComponent: () => import('./groups/groups.page').then(m=>m.GroupsPage), title:'Кебабаріум · Групи' },
  { path: 'not-found', component: NotFoundPage },
  { path: 'me', canMatch: [authGuard], loadComponent: () => import('./pages/me/me.page').then((m) => m.MePage), title: 'Кебабаріум · Профіль' },
  { path: 'admin', canMatch: [adminGuard], loadComponent: () => import('./admin/admin.page').then((m) => m.AdminPage), title: 'Кебабаріум · Admin' },
  { path: ':city/place/:id', component: PlacePage },
  { path: ':city', loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
    title: route => 'Шаурма та кебаб · ' + (route.params['city']==='sumy'?'Суми':'Львів') + ' | Кебабаріум' },
  { path: '**', component: NotFoundPage },
];
