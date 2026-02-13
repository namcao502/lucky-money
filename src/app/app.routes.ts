import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { HomePage } from './pages/home/home';
import { LoginPage } from './pages/login/login';
import { RoomListPage } from './pages/room-list/room-list';
import { RoomPage } from './pages/room/room';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'home', component: HomePage, canActivate: [authGuard] },
  { path: 'rooms', component: RoomListPage, canActivate: [authGuard] },
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'room/:code', component: RoomPage, canActivate: [authGuard] },
  { path: '**', redirectTo: 'home' },
];
