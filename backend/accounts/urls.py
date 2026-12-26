from django.urls import path

from . import views

app_name = "accounts"

urlpatterns = [
    path("csrf/", views.csrf, name="csrf"),
    path("me/", views.me, name="me"),
    path("register/", views.register, name="register"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("profile/", views.profile, name="profile"),
    path("photo/", views.profile_photo, name="profile-photo"),
    path("password/change/", views.change_password, name="password-change"),
    path("delete/", views.delete_account, name="delete-account"),
]
